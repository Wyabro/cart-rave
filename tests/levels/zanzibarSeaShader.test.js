import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect, afterEach } from "vitest";
import {
  patchSundialOceanMaterial,
  buildSundialGullGeometry,
  sundialWaveLift,
  SUNDIAL_SWELLS,
} from "../../src/levels/zanzibarPlatform.js";
import { setWaterDeathEnvironment } from "../../src/effects/waterDeathFx.js";

const src = readFileSync(new URL("../../src/levels/zanzibarPlatform.js", import.meta.url), "utf8");
const tslSrc = readFileSync(new URL("../../src/webgpu/redRockSundialTsl.js", import.meta.url), "utf8");

describe("Sundial Station ocean shader & seascape upgrades (SUNDIAL-GFX-SEA-1)", () => {
  afterEach(() => {
    setWaterDeathEnvironment(null);
  });

  it("keeps the splash height sample on the animated swell near the station and flat at sea", () => {
    // Crests move when headings change. Check the whole band where carts land.
    const samples = [];
    for (let i = 0; i < 180; i++) {
      const angle = i * Math.PI / 90;
      for (const r of [36, 42, 48]) {
        samples.push(sundialWaveLift(Math.cos(angle) * r, Math.sin(angle) * r, 3.85));
      }
    }
    expect(Math.max(...samples)).toBeGreaterThan(0.4);
    expect(Math.min(...samples)).toBeLessThan(-0.3);
    expect(Math.abs(sundialWaveLift(80, 120, 3.85))).toBe(0);
  });

  it("breaks the two repeating crest spacings without adding frame noise", () => {
    // Offsets along the old 23 m and 38 m diamond lattice. Normalized
    // similarity was ~0.88 for each offset in the previous field.
    for (const [dx, dz] of [[-12.14, 19.42], [33.82, 17.76]]) {
      let overlap = 0, energy = 0;
      for (let x = -25; x <= 25; x += 5) {
        for (let z = -25; z <= 25; z += 5) {
          for (let t = 0; t < 20; t += 2) {
            const a = sundialWaveLift(x, z, t);
            const b = sundialWaveLift(x + dx, z + dz, t);
            overlap += a * b;
            energy += (a*a + b*b) * 0.5;
          }
        }
      }
      expect(Math.abs(overlap / energy)).toBeLessThan(0.5);
    }
    const at = t => sundialWaveLift(-32, 30, t);
    for (let t = 0; t < 10; t += 0.1) {
      expect(at(t)).toBe(at(t));
      expect(Math.abs(at(t) - at(t + 1 / 60))).toBeLessThan(0.04);
    }
  });

  it("keeps the WebGPU ocean glint aligned as the sunset drifts", async () => {
    const { createSundialOceanTsl } = await import("../../src/webgpu/redRockSundialTsl.js");
    const sunDir = new THREE.Vector3(1, 0, 0);
    const source = new THREE.MeshPhysicalMaterial();
    const skyMap = new THREE.Texture();
    const tuning = { waveScale: 1.12, rippleStrength: 0.94, glintIntensity: 1.08 };
    const { material, oceanUniforms } = createSundialOceanTsl(source, {
      sunDir, detail: 1, stationRadius: 34.3, foamMap: null, skyMap, tuning, swells: SUNDIAL_SWELLS,
      boothLegs: new THREE.Vector3(), sunDistance: 430, sunHeight: 14,
    });
    try {
      expect(oceanUniforms.uWaveScale.value).toBe(tuning.waveScale);
      expect(oceanUniforms.uRippleStrength.value).toBe(tuning.rippleStrength);
      expect(oceanUniforms.uGlintIntensity.value).toBe(tuning.glintIntensity);
      expect(material.specularIntensity).toBeLessThan(0.1);
      for (const angle of [0.015, -0.015, 0]) {
        sunDir.set(Math.cos(angle), 0, Math.sin(angle));
        expect(oceanUniforms.uOceanSunDir.value.toArray()).toEqual(sunDir.toArray());
      }
    } finally {
      material.dispose();
      skyMap.dispose();
      source.dispose();
    }
  });

  it("chains patchSundialOceanMaterial cleanly before waterDeathFx impact ripples", () => {
    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x102029, ior: 1.333 });
    const sunDir = new THREE.Vector3(0.7, 0, 0.7).normalize();
    const skyMap = new THREE.Texture();
    const oceanUniforms = patchSundialOceanMaterial(waterMat, {
      sunDir,
      skyMap,
      detail: 1.0,
      stationRadius: 34.3,
    });

    expect(waterMat.userData.sundialOceanPatched).toBe(true);
    expect(waterMat.userData.sundialOceanUniforms).toBe(oceanUniforms);

    // Chain waterDeathFx ripple injection on top of the ocean material — same order as initZanzibarPlatform.
    setWaterDeathEnvironment({
      scene: new THREE.Scene(),
      waterY: -6.0,
      waterMat,
    });

    expect(waterMat.userData.waterRipplePatched).toBe(true);
    expect(waterMat.customProgramCacheKey()).toContain("|sundialOceanV1|waterRippleV2caustic");

    // Simulate Three.js compiling the chained material.
    const fakeShader = {
      uniforms: {},
      vertexShader: [
        "#include <common>",
        "void main() {",
        "#include <project_vertex>",
        "}",
      ].join("\n"),
      fragmentShader: [
        "#include <common>",
        "void main() {",
        "#include <normal_fragment_maps>",
        "#include <lights_fragment_end>",
        "}",
      ].join("\n"),
    };

    waterMat.onBeforeCompile(fakeShader, /** @type {any} */ ({}));

    // Both uniform sets must be bound.
    expect(fakeShader.uniforms.uOceanTime).toBe(oceanUniforms.uOceanTime);
    expect(fakeShader.uniforms.uOceanSunDir).toBe(oceanUniforms.uOceanSunDir);
    expect(fakeShader.uniforms.uOceanSunPower).toBe(oceanUniforms.uOceanSunPower);
    expect(fakeShader.uniforms.uOceanSky.value).toBe(skyMap);
    expect(fakeShader.fragmentShader).toContain("textureLod( uOceanSky");
    expect(fakeShader.fragmentShader).not.toContain("cloudBand");
    expect(fakeShader.uniforms.uOceanDetail).toBe(oceanUniforms.uOceanDetail);
    expect(fakeShader.uniforms.uOceanStationRadius).toBe(oceanUniforms.uOceanStationRadius);
    expect(fakeShader.uniforms.uHasOceanDetail).toBe(oceanUniforms.uHasOceanDetail);
    expect(fakeShader.uniforms.uRippleData).toBeDefined();
    expect(fakeShader.uniforms.uRippleTime).toBeDefined();
    // Legacy global ambient caustic diffuse wash stays disabled on Sundial's ocean shader.
    expect(waterMat.userData.waterRippleUniforms.uAmbientCaustic.value).toBe(0);

    // Distinct varyings — no redefinition collision in GLSL.
    expect(fakeShader.vertexShader).toContain("varying vec3 vOceanWorldPos;");
    expect(fakeShader.vertexShader).toContain("varying vec3 vWaterWorldPos;");
    expect(fakeShader.fragmentShader).toContain("evalSundialOceanWave");
    expect(fakeShader.fragmentShader).toContain("sundialGgx");
    expect(fakeShader.fragmentShader).toContain("sundialOceanWorldN");
    expect(fakeShader.fragmentShader).toContain("uRippleData");
    expect(fakeShader.fragmentShader).toContain("reflectedLight.directSpecular");
    expect(fakeShader.fragmentShader).toContain("reflectedLight.indirectSpecular");

    // NaN-safety: every pow() in the combined ocean + ripple fragment shader must guard its base with max().
    for (const call of fakeShader.fragmentShader.match(/\bpow\s*\([^)]+\)/g) || []) {
      expect(call).toMatch(/\bpow\s*\(\s*max\s*\(/);
    }
    expect(fakeShader.fragmentShader).toContain(
      "dot( oceanRefl.xz, oceanRefl.xz ) > 1e-10 ? atan( oceanRefl.z, oceanRefl.x ) : 0.0",
    );

    waterMat.dispose();
    skyMap.dispose();
  });

  it("guards atan(0, 0) on horizontal length in both WebGL and WebGPU ocean sky reflections", () => {
    expect(src).toContain(
      "float reflAz = dot( oceanRefl.xz, oceanRefl.xz ) > 1e-10 ? atan( oceanRefl.z, oceanRefl.x ) : 0.0;",
    );
    expect(src).not.toMatch(/atan\s*\([^)]*\+\s*1e-6/);

    expect(tslSrc).toContain(
      "const reflAz = select(dot(refl.xz, refl.xz).greaterThan(1e-10), atan(refl.z, refl.x), float(0.0));",
    );
    expect(tslSrc).not.toMatch(/atan\s*\([^)]*\.add\s*\(\s*1e-6\s*\)/);
  });

  it("samples opts.foamMap with explicit LOD inside non-uniform If() in redRockSundialTsl", async () => {
    const foamBranch = tslSrc.slice(
      tslSrc.indexOf("If(dSolid.lessThan(7.8)"),
      tslSrc.indexOf("const wcFade"),
    );
    const foamSamples = foamBranch.match(/texture\(opts\.foamMap,[^\n]+/g) || [];
    expect(foamSamples).toHaveLength(2);
    for (const call of foamSamples) {
      expect(call).toContain(".level(float(0.0))");
    }

    const { createSundialOceanTsl } = await import("../../src/webgpu/redRockSundialTsl.js");
    const sunDir = new THREE.Vector3(1, 0, 0);
    const source = new THREE.MeshPhysicalMaterial();
    const skyMap = new THREE.Texture();
    const foamMap = new THREE.Texture();
    const { material } = createSundialOceanTsl(source, {
      sunDir, detail: 1, stationRadius: 34.3, foamMap, skyMap,
      tuning: { waveScale: 1, rippleStrength: 1, glintIntensity: 1 },
      swells: SUNDIAL_SWELLS, boothLegs: new THREE.Vector3(), sunDistance: 430, sunHeight: 14,
    });
    try {
      expect(material.roughnessNode).toBeTruthy();
      expect(material.emissiveNode).toBeTruthy();
    } finally {
      material.dispose();
      foamMap.dispose();
      skyMap.dispose();
      source.dispose();
    }
  });

  it("builds a symmetric V-wing gull silhouette with positive dihedral lift", () => {
    const geo = buildSundialGullGeometry();
    const pos = geo.getAttribute("position");
    const norm = geo.getAttribute("normal");
    expect(pos.count).toBeGreaterThanOrEqual(18);
    expect(norm.count).toBe(pos.count);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }

    // Symmetric wingspan, elevated wing arch, forward nose along +Z.
    expect(maxX).toBeCloseTo(-minX, 5);
    expect(maxX).toBeGreaterThan(0.9);
    expect(maxY - minY).toBeGreaterThan(0.15);
    expect(maxZ).toBeGreaterThan(0.3);

    geo.dispose();
  });

  it("preserves the #ff5a22 waterline horizon melt and seeded sky dome", () => {
    const skyFn = src.slice(src.indexOf("function buildSkyTexture()"), src.indexOf("function buildSunsetEnvTexture()"));
    expect(skyFn).toContain('grad.addColorStop(0.505, "#ff5a22")');
    expect(skyFn).toContain("makeCityRng(");
    expect(skyFn).not.toContain("Math.random()");
  });
});
