// crowdInstanceRange.test.js — PT3-CROWD GPU-driven crowd animation & zero per-frame
// instanceMatrix CPU uploads (superseding the old round-robin CPU batcher).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";

const effectsSrc = readFileSync(new URL("../../src/effects/crowd.js", import.meta.url), "utf8");

/** Source of `crowd.js` between two top-level markers (exclusive of the end marker). */
function sourceBetween(startMarker, endMarker) {
  const start = effectsSrc.indexOf(startMarker);
  expect(start).toBeGreaterThan(-1);
  const end = effectsSrc.indexOf(endMarker, start);
  expect(end).toBeGreaterThan(start);
  return effectsSrc.slice(start, end);
}

const initCrowdBody = sourceBetween("export function initCrowd(", "function applyCrowdBudget(");
const updateCrowdBody = sourceBetween("export function updateCrowd(", "export { crowdLayers");

describe("three r185 instance buffer API", () => {
  it("exposes DynamicDrawUsage and InstancedBufferAttribute for GPU attributes", () => {
    expect(THREE.DynamicDrawUsage).toBe(35048);
    const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 4);
    expect(mesh.instanceMatrix.itemSize).toBe(16);
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
    expect(attr.itemSize).toBe(4);
  });
});

describe("crowd.js GPU-driven audience animation", () => {
  it("keeps WebGL spotlight and Night Shift cone power bases positive at grazing angles", () => {
    const night = readFileSync(new URL("../../src/levels/nightThreatLighting.js", import.meta.url), "utf8");
    const cone = night.match(/float fresnel = (.*);/)[1];
    expect(cone).toMatch(/^pow\(max\(1e-5, abs\(dot\(/);
    expect(effectsSrc).not.toMatch(/\bpow\((?!max\(1e-5,)/);
  });

  it("uploads static instanceMatrix once at init and performs zero per-frame instanceMatrix rewrites", () => {
    expect(initCrowdBody).toMatch(/cartMesh\.instanceMatrix\.needsUpdate\s*=\s*true/);
    expect(updateCrowdBody).not.toMatch(/instanceMatrix\.needsUpdate/);
    expect(updateCrowdBody).not.toMatch(/setMatrixAt\(/);
  });

  it("drives beat bounce, sway, spotlight sweeps, and KO waves via shared GPU uniforms", () => {
    expect(initCrowdBody).toMatch(/setAttribute\("aCrowdMeta"/);
    expect(updateCrowdBody).toMatch(/crowdUniforms\.uBeatPhase\.value/);
    expect(updateCrowdBody).toMatch(/crowdUniforms\.uBeatAmp\.value/);
    expect(updateCrowdBody).toMatch(/crowdUniforms\.uKoWave\.value/);
    expect(updateCrowdBody).toMatch(/crowdUniforms\.uReducedMotion\.value/);
  });

  it("instances crowd bulbs into a single draw call and hides layers cleanly when budget <= 0", () => {
    expect(initCrowdBody).toMatch(/crowdBulbInstancedMesh\s*=\s*new THREE\.InstancedMesh\(/);
    const budgetBody = sourceBetween("function applyCrowdBudget(", "export function updateCrowd(");
    expect(budgetBody).toMatch(/if\s*\(safeBudget\s*<=\s*0/);
    expect(budgetBody).toMatch(/layer\.mesh\.count\s*=\s*0/);
  });

  it("preserves alphaTest cutouts and guards spotlight pow() bases in WebGPU and WebGL crowd shaders (R2)", () => {
    const tslSrc = readFileSync(new URL("../../src/webgpu/cartRaveTsl.js", import.meta.url), "utf8");
    const tslStart = tslSrc.indexOf("export function createLitCrowdCartTsl(");
    const tslEnd = tslSrc.indexOf("export function createCrowdGlowstickTsl(", tslStart);
    const crowdTslBody = tslSrc.slice(tslStart, tslEnd);
    expect(crowdTslBody).toMatch(/mat\.opacityNode\s*=/);
    expect(crowdTslBody).not.toMatch(/pow\(\s*max\(\s*float\(0\.0\)/);
    expect(effectsSrc).not.toMatch(/pow\(\s*max\(\s*0\.0\s*,\s*cos\(/);
  });
});
