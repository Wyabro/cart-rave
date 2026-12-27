// @vitest-environment happy-dom
import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import { CART_WEAR_CACHE_KEY, applyCartWear } from "../../src/carts/cartWear.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";

/** @returns {{ vertexShader: string, fragmentShader: string, uniforms: Record<string, unknown> }} */
function physicalShader() {
  return {
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    uniforms: {},
  };
}

describe("applyCartWear", () => {
  it("injects wear after the colour, roughness, metalness, emissive and lighting chunks", () => {
    const mat = new THREE.MeshPhysicalMaterial();
    const geometry = new THREE.BoxGeometry(1, 2, 1);
    expect(applyCartWear(mat, "body", geometry, 2.25)).toBe(true);

    const shader = physicalShader();
    mat.onBeforeCompile(/** @type {any} */ (shader), /** @type {any} */ (null));

    expect(shader.vertexShader).toMatch(/#include <begin_vertex>\s+vWearPos = transformed \* uWearScale;/);
    const fs = shader.fragmentShader;
    const at = (s) => fs.indexOf(s);
    expect(at("float wearGrime")).toBeGreaterThan(at("#include <color_fragment>"));
    expect(at("roughnessFactor = clamp( roughnessFactor + wearScuff")).toBeGreaterThan(at("#include <roughnessmap_fragment>"));
    expect(at("metalnessFactor = mix( metalnessFactor")).toBeGreaterThan(at("#include <metalnessmap_fragment>"));
    expect(at("material.clearcoatRoughness = clamp")).toBeGreaterThan(at("#include <lights_physical_fragment>"));
    // * Wear may only dim the neon (never add to it), after the emissive map is applied.
    const emissiveWear = fs.match(/totalEmissiveRadiance[^;]*wear[^;]*;/g) ?? [];
    expect(emissiveWear).toHaveLength(1);
    expect(emissiveWear[0]).toMatch(/^totalEmissiveRadiance \*= 1\.0 - clamp\(/);
    expect(at("totalEmissiveRadiance *= 1.0 - clamp")).toBeGreaterThan(at("#include <emissivemap_fragment>"));
    expect(at("#include <emissivemap_fragment>")).toBeGreaterThan(at("float wearChip"));

    const uniforms = /** @type {Record<string, { value: any }>} */ (shader.uniforms);
    // * Every wear uniform a stage reads must be declared in that stage.
    for (const stage of [shader.vertexShader, fs]) {
      const used = new Set(stage.match(/\buWear\w+/g) ?? []);
      for (const name of used) {
        expect(stage, `${name} undeclared`).toMatch(new RegExp(`uniform \\w+ ${name};`));
        expect(uniforms[name], `${name} unbound`).toBeDefined();
      }
    }
    expect(uniforms.uWearScale.value).toBe(2.25);
    expect(uniforms.uWearBoxMin.value.toArray()).toEqual([-0.5, -1, -0.5]);
    expect(uniforms.uWearBoxMax.value.toArray()).toEqual([0.5, 1, 0.5]);
    expect(uniforms.uWearChip.value).toBeGreaterThan(0);
    expect(mat.customProgramCacheKey()).toBe(CART_WEAR_CACHE_KEY);
  });

  it("chains an existing onBeforeCompile and applies only once", () => {
    const mat = new THREE.MeshPhysicalMaterial();
    let prevCalls = 0;
    mat.onBeforeCompile = () => {
      prevCalls += 1;
    };
    expect(applyCartWear(mat, "wheel", null, 1)).toBe(true);
    expect(applyCartWear(mat, "wheel", null, 1)).toBe(false);
    mat.onBeforeCompile(/** @type {any} */ (physicalShader()), /** @type {any} */ (null));
    expect(prevCalls).toBe(1);
  });

  it("leaves the face, smile, trim and non-physical materials clean", () => {
    for (const role of ["face", "faceFrame", "faceLens", "smile", "trim", "unknown"]) {
      const mat = new THREE.MeshPhysicalMaterial();
      expect(applyCartWear(mat, role, null, 1)).toBe(false);
      expect(mat.userData.cartWear).toBeUndefined();
    }
    const standard = new THREE.MeshStandardMaterial();
    expect(applyCartWear(/** @type {any} */ (standard), "body", null, 1)).toBe(false);
  });

  it("gives each material its own scuff layout", () => {
    const a = new THREE.MeshPhysicalMaterial();
    const b = new THREE.MeshPhysicalMaterial();
    applyCartWear(a, "body", null, 1);
    applyCartWear(b, "body", null, 1);
    const seedA = /** @type {any} */ (a.userData.cartWearUniforms).uWearSeed.value;
    const seedB = /** @type {any} */ (b.userData.cartWearUniforms).uWearSeed.value;
    expect(seedA.equals(seedB)).toBe(false);
  });
});

describe("GFX-21 cart finishes", () => {
  afterEach(() => setSessionQualityTier(null));

  function part(role, scale = 2.25) {
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x22e6ff, roughness: .16, clearcoat: .25 });
    mat.userData.raveGltfPartRole = role;
    if (role === "wheel") mat.metalnessMap = mat.map = new THREE.Texture();
    applyCartWear(mat, role, null, scale);
    return mat;
  }

  it.each(["low", "medium", "high-lite"])("leaves the %s material inputs untouched", tier => {
    setSessionQualityTier(tier);
    expect(part("body").defines.CART_ENAMEL).toBeUndefined();
    expect(part("wheel").clearcoatMap).toBeNull();
    expect(part("handle").roughness).toBe(.16);
  });

  it("separates steel, enamel, plastic and tread and keeps shared prop wear independent", () => {
    setSessionQualityTier("high");
    const basket = part("body"), wheel = part("wheel"), handle = part("handle");
    expect(part("fork").roughness).toBeLessThan(basket.roughness);
    expect(basket.roughness).toBeLessThan(handle.roughness);
    expect(handle.roughness).toBeLessThan(wheel.roughness);
    expect(wheel.clearcoatMap).toBe(wheel.metalnessMap);
    expect(basket.color.getHex()).toBe(0x22e6ff);
    expect(basket.defines.CART_ENAMEL).toBe(1);
    const prop = new THREE.MeshPhysicalMaterial({ roughness: .44 });
    applyCartWear(prop, "body", null, 1);
    expect(prop.roughness).toBe(.44);
    expect(prop.defines.CART_ENAMEL).toBeUndefined();
  });

  it("gives a cart rebuilt after an automatic drop the shaders it started with", () => {
    const enamel = () => {
      const mat = new THREE.MeshPhysicalMaterial();
      mat.userData.raveGltfPartRole = "body";
      applyCartWear(mat, "body");
      return JSON.stringify(mat.defines);
    };
    setSessionQualityTier("high");
    const before = enamel();
    for (const tier of ["high-lite", "medium", "low"]) {
      setSessionQualityTier(tier, { automatic: true });
      expect(enamel(), tier).toBe(before);
    }
    setSessionQualityTier("medium");
    expect(enamel()).not.toBe(before);
  });

  it("carries the printed basket through Ultra and keys the coat by model scale", async () => {
    setSessionQualityTier("ultra");
    const { applyCartPattern } = await import("../../src/carts/cartPatterns.js");
    const { upgradeCartMaterialToTsl } = await import("../../src/webgpu/cartRaveTsl.js");
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), part("body"));
    mesh.name = "CartFrame";
    mesh.geometry.setAttribute("uv1", mesh.geometry.getAttribute("uv").clone());
    applyCartPattern(mesh, "diamond", 0x22e6ff, { allowFoil: true });
    const uniforms = mesh.material.userData.cartPatternUniforms;
    const upgraded = upgradeCartMaterialToTsl(mesh, uniforms, true);
    expect(upgraded.userData.cartPatternUniforms).toBe(uniforms);
    expect(upgraded.clearcoatNode.isNode).toBe(true);
    expect(upgraded.clearcoatRoughnessNode.isNode).toBe(true);
    const other = new THREE.Mesh(mesh.geometry, part("body", 1));
    expect(upgradeCartMaterialToTsl(other, uniforms, true)._cartGraphKey).not.toBe(upgraded._cartGraphKey);
  });
});
