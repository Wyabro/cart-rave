import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { buildCart, updateCartVisuals } from "../../src/carts/cart.js";
import {
  makePatternMiniCartSvg,
  patternSvgParts,
} from "../../src/carts/cartPatternConfig.js";
import {
  FOIL_EMISSIVE_GLSL,
  FOIL_VERTEX_GLSL,
  applyCartPattern,
  syncBasketUprights,
} from "../../src/carts/cartPatterns.js";
import {
  applyRaveGltfColorToCache,
  applyRaveGltfLeaderGlow,
  setEmissiveTrimMul,
} from "../../src/carts/cartRaveGltf.js";
import { CART_THEMES } from "../../src/carts/cartThemeConfig.js";
import {
  applyCartTheme,
  applyThemeChargeGlow,
  applyThemeColorToCache,
  applyThemeLeaderGlow,
  buildCartThemeMaterialCache,
  disposeCartThemeResources,
} from "../../src/carts/cartThemes.js";
import { CART_WEAR_CACHE_KEY, applyCartWear } from "../../src/carts/cartWear.js";
import {
  invalidateCustomizationCache,
  resolveCartNeonCss,
  resolveCartNeonHex,
  savePlayerCustomization,
} from "../../src/carts/customization.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { cartEmissiveIntensityForHex, emissiveRefHexForNeonHex } from "../../src/utils.js";

describe("src/carts QA regression suite", () => {
  it("patternSvgParts renders defs and overlay for all multicolor patterns", () => {
    for (const id of ["honeycomb", "diamond", "cubes"]) {
      const { defs, overlay } = patternSvgParts(id, "#ff2bd6", `test-${id}`);
      expect(defs).toContain(`id="test-${id}-tile"`);
      expect(defs).toContain(`id="test-${id}-wire"`);
      expect(overlay).toContain(`clip-path="url(#test-${id}-wire)"`);
    }
  });

  it("makePatternMiniCartSvg emits distinct deterministic uids", () => {
    const a = makePatternMiniCartSvg("stripes", "#00e5ff");
    const b = makePatternMiniCartSvg("stripes", "#00e5ff");
    const idA = /id="(m\d+)-tile"/.exec(a)?.[1];
    const idB = /id="(m\d+)-tile"/.exec(b)?.[1];
    expect(idA).toBeTruthy();
    expect(idB).toBeTruthy();
    expect(idA).not.toBe(idB);
  });

  it("cartPatterns binds a non-null fallback mask on classic and avoids double sRGB→linear", () => {
    const cart = buildCart(0xff7a1a);
    const frame = /** @type {THREE.Mesh} */ (cart.getObjectByName("CartFrame"));
    const mat = /** @type {THREE.MeshPhysicalMaterial} */ (frame.material);

    applyCartPattern(cart, "classic", 0xff7a1a);
    const uniforms = mat.userData.cartPatternUniforms;
    expect(uniforms.uPatternMask.value).toBeInstanceOf(THREE.DataTexture);

    const prevDocument = globalThis.document;
    globalThis.document = /** @type {any} */ ({
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    });
    try {
      applyCartPattern(cart, "stripes", 0xff7a1a);
    } finally {
      globalThis.document = prevDocument;
    }
    const expected = new THREE.Color().setHex(0xff7a1a);
    // TINT_SCALE = 0.38; double-conversion would crush green from ~0.074 down to ~0.012.
    expect(uniforms.uPatternTint.value.g).toBeCloseTo(expected.g * 0.38, 4);
    expect(uniforms.uFoilNeon.value.g).toBeCloseTo(expected.g, 4);
  });

  it("keeps the frame material and animation on both mapped supports after a respawn", () => {
    const root = new THREE.Group();
    const frame = new THREE.Mesh();
    const posts = [15, 16].map((id) => {
      const post = new THREE.Mesh();
      post.name = "tripo_part_" + id;
      post.geometry.setAttribute("uv1", new THREE.Float32BufferAttribute([0, 0], 2));
      root.add(post);
      return post;
    });
    for (let i = 0; i < 2; i++) {
      frame.material = new THREE.MeshPhysicalMaterial();
      frame.onBeforeRender = vi.fn();
      syncBasketUprights(root, frame);
      for (const post of posts) {
        expect(post.material).toBe(frame.material);
        expect(post.onBeforeRender).toBe(frame.onBeforeRender);
      }
    }
  });

  it("moves the human Cubes and Diamond reflections and respects the flash setting", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial());
    mesh.name = "CartFrame";
    const flashes = settingsStore.getState().impactFlashesEnabled;
    const clock = vi.spyOn(performance, "now").mockReturnValue(1600);
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    try {
      settingsStore.setState({ impactFlashesEnabled: true });
      const paint = (pattern, allowFoil) => applyCartPattern(mesh, pattern, 0xff2bd6, { allowFoil });
      paint("cubes", true);
      const u = mesh.material.userData.cartPatternUniforms;
      const texture = u.uPatternMask.value;
      expect(u.uFoilPhase.value).toBe(0.25);
      clock.mockReturnValue(3200);
      expect(u.uFoilPhase.value).toBe(0.5);
      expect(u.uPatternMask.value).toBe(texture);
      settingsStore.setState({ impactFlashesEnabled: false });
      expect(u.uFoilPhase.value).toBe(0);
      settingsStore.setState({ impactFlashesEnabled: true });
      paint("cubes", false);
      expect(u.uFoilPhase.value).toBe(0);
      paint("diamond", true);
      expect(u.uFoilPhase.value).toBe(0.5);
      paint("diamond", false);
      expect(u.uFoilPhase.value).toBe(0);
      paint("honeycomb", true);
      expect(u.uFoilPhase.value).toBe(0);
    } finally {
      settingsStore.setState({ impactFlashesEnabled: flashes });
      clock.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("restores the satin finish and clears foil when the player returns to Classic", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial());
    mesh.name = "CartFrame";
    mesh.geometry.setAttribute("uv1", mesh.geometry.getAttribute("uv"));
    const saved = globalThis.document;
    globalThis.document = /** @type {any} */ ({
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    });
    try {
      const paint = (id, allowFoil = true) => applyCartPattern(mesh, id, 0xff2bd6, { allowFoil });
      paint("classic");
      const u = mesh.material.userData.cartPatternUniforms;
      const satin = u.uPatternMask.value;
      expect(satin.isCanvasTexture).toBe(true);
      expect(u.uPatternRepeat.value).toBe(1);
      expect(u.uPatternStrength.value).toBeGreaterThan(0);
      for (const id of ["stripes", "checker", "dots", "waves", "bolt", "honeycomb", "diamond", "cubes"]) {
        paint(id);
        const texture = u.uPatternMask.value;
        expect(texture).not.toBe(satin);
        expect(u.uFoilStrength.value).toBe(Number(id !== "stripes" && id !== "checker"));
        expect(u.uFoilPrism.value).toBe(id === "diamond" ? 2 : Number(id === "cubes"));
        paint(id, false);
        expect(u.uPatternMask.value).toBe(texture);
        expect(u.uFoilStrength.value).toBe(0);
        expect(u.uFoilPrism.value).toBe(0);
      }
      for (const id of ["chevron", "starburst", "barcode"]) {
        paint(id);
        expect(u.uPatternMulticolor.value).toBe(2);
        expect(u.uFoilStrength.value).toBe(1);
        expect(u.uFoilPrism.value).toBe(3);
        paint(id, false);
        expect(u.uFoilStrength.value).toBe(0);
        expect(u.uFoilPrism.value).toBe(0);
        expect(u.uPatternRepeat.value).toBeLessThan(0);
        expect(.5 * u.uPatternRepeat.value + u.uPatternOffset.value).toBeCloseTo(.5);
      }
      paint("cubes");
      expect(u.uPatternOffset.value).toBe(0);
      expect(u.uPatternRepeat.value).toBeGreaterThan(0);
      paint("classic");
      expect(u.uPatternMulticolor.value).toBe(0);
      expect(u.uFoilStrength.value).toBe(0);
      expect(u.uFoilPrism.value).toBe(0);
      expect(u.uPatternMask.value).toBe(satin);
      expect(mesh.material.userData.cartPatternEnabled).toBe(false);
    } finally {
      globalThis.document = saved;
    }
  });

  it("foil shader avoids parallel-normal NaN on front/back faces", () => {
    expect(FOIL_VERTEX_GLSL).toContain("foilFallbackAxis");
    expect(FOIL_VERTEX_GLSL).toContain("cross( foilN");
    expect(FOIL_EMISSIVE_GLSL).toContain("length( foilGRaw ) > 1e-4");
    expect(FOIL_EMISSIVE_GLSL).toContain("length( foilTRaw ) > 1e-4");
  });

  it("applyCartTheme does not dispose shared chrome handle material", () => {
    const cart = buildCart(0x00e5ff);
    const handle = /** @type {THREE.Mesh} */ (cart.getObjectByName("CartHandle"));
    const sharedMat = /** @type {THREE.Material} */ (handle.material);
    const spy = vi.spyOn(sharedMat, "dispose");

    applyCartTheme(cart, "rave", 0x00e5ff);

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("applyThemeColorToCache applies theme emissiveMul once (not squared)", () => {
    const cart = buildCart(0xff2ec4);
    const cache = buildCartThemeMaterialCache(cart);
    const neon = 0xff2ec4;

    applyThemeColorToCache(cache, "rave", neon, 1);

    const expected = cartEmissiveIntensityForHex(
      emissiveRefHexForNeonHex(neon),
      CART_THEMES.rave.frameMaterial.emissiveMul,
    );
    expect(cache.frameMats[0].emissiveIntensity).toBeCloseTo(expected, 5);
  });

  it("applyThemeLeaderGlow null-guards cache and converts neonHex via linear color space", () => {
    expect(() => applyThemeLeaderGlow(null, "rave", 0xff7a1a, 0.5, 2)).not.toThrow();

    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    mat.emissive = new THREE.Color(0x000000);
    const cache = {
      frameMats: [mat],
      frameBodyMats: [mat],
      accentMats: [mat],
      frameGlowMats: [mat],
    };

    applyThemeLeaderGlow(cache, "rave", 0xff7a1a, 0, 2);
    const linear = new THREE.Color().setHex(0xff7a1a);
    expect(mat.emissive.r).toBeCloseTo(linear.r, 5);
    expect(mat.emissive.g).toBeCloseTo(linear.g, 5);
    expect(mat.emissive.b).toBeCloseTo(linear.b, 5);
  });

  it("applyThemeChargeGlow does not drop emissive brightness at readyThreshold", () => {
    const makeGltfCache = () => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
      mat.emissive = new THREE.Color(0x000000);
      const cache = {
        isRaveGltf: true,
        frameMats: [bodyMat, mat],
        frameBodyMats: [bodyMat],
        accentMats: [mat],
        frameGlowMats: [mat],
      };
      setEmissiveTrimMul(cache, "stripes");
      return { cache, mat };
    };

    const pre = makeGltfCache();
    const ready = makeGltfCache();
    // smoothstep(0.84) ≈ 0.931 >= 0.92; smoothstep(0.82) ≈ 0.914 < 0.92
    applyThemeChargeGlow(pre.cache, "rave", 0xff2ec4, 0.82, 1000);
    applyThemeChargeGlow(ready.cache, "rave", 0xff2ec4, 0.85, 1000);

    expect(ready.mat.emissiveIntensity).toBeGreaterThan(pre.mat.emissiveIntensity);
  });

  it("disposeCartThemeResources leaves shared GLTF textures intact", () => {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const spy = vi.spyOn(tex, "dispose");
    const mat = new THREE.MeshStandardMaterial({ map: tex });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);
    mesh.name = "CartFrame";
    mesh.userData.preserveGltfMaps = true;
    const root = new THREE.Group();
    root.userData.isRaveGltf = true;
    root.add(mesh);

    disposeCartThemeResources(root);
    expect(spy).not.toHaveBeenCalled();

    // Even without root.userData.isRaveGltf, preserveGltfMaps protects the texture.
    root.userData.isRaveGltf = false;
    disposeCartThemeResources(root);
    expect(spy).not.toHaveBeenCalled();

    spy.mockRestore();
    tex.dispose();
    mat.dispose();
    mesh.geometry.dispose();
  });

  it("applyRaveGltfColorToCache and applyRaveGltfLeaderGlow do not trigger mat.needsUpdate", () => {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    accentMat.emissive = new THREE.Color(0x000000);
    const cache = {
      isRaveGltf: true,
      frameMats: [bodyMat, accentMat],
      frameBodyMats: [bodyMat],
      accentMats: [accentMat],
      frameGlowMats: [accentMat],
    };
    const bodyVer = bodyMat.version;
    const accentVer = accentMat.version;

    applyRaveGltfColorToCache(cache, 0xff7a1a, 1);
    applyRaveGltfLeaderGlow(cache, 0xff7a1a, 0, 2);

    expect(bodyMat.version).toBe(bodyVer);
    expect(accentMat.version).toBe(accentVer);

    const linear = new THREE.Color().setHex(0xff7a1a);
    expect(accentMat.emissive.g).toBeCloseTo(linear.g, 5);
  });

  it("applyCartWear chains an existing customProgramCacheKey without clobbering it", () => {
    const mat = new THREE.MeshPhysicalMaterial();
    mat.customProgramCacheKey = () => "customPrefix:1";
    const geo = new THREE.BoxGeometry(1, 1, 1);

    applyCartWear(mat, "body", geo, 1);
    expect(mat.customProgramCacheKey()).toBe(`customPrefix:1:${CART_WEAR_CACHE_KEY}`);

    geo.dispose();
    mat.dispose();
  });

  it("customization rejects whitespace/boolean lookHex, masks numeric slot.color, and accepts color='custom'", () => {
    expect(resolveCartNeonHex({ kind: "human", color: "neonCyan", lookHex: "   " })).not.toBe(0);
    expect(resolveCartNeonHex({ kind: "human", color: "neonCyan", lookHex: /** @type {any} */ (false) })).not.toBe(0);
    expect(resolveCartNeonHex({ kind: "npc", color: -1 })).toBe(0xffffff);
    expect(resolveCartNeonCss({ kind: "npc", color: -1 })).toBe("#ffffff");

    invalidateCustomizationCache();
    savePlayerCustomization({ colorMode: "preset", color: "neonPink" });
    const updated = savePlayerCustomization({ color: "custom", customHue: 120 });
    expect(updated.colorMode).toBe("custom");
    expect(updated.customHue).toBe(120);
  });

  it("procedural caster swivel damping is framerate-independent (60Hz vs 120Hz)", () => {
    const cart60 = buildCart(0x00e5ff);
    const cart120 = buildCart(0x00e5ff);
    const vel = new THREE.Vector3(6, 0, 2);

    updateCartVisuals(cart60, vel, 1 / 60, 0);
    updateCartVisuals(cart120, vel, 1 / 120, 0);
    updateCartVisuals(cart120, vel, 1 / 120, 0);

    const yaw60 = cart60.userData.cartVisual.casterYawGroups[0].userData.smoothedSwivelYaw;
    const yaw120 = cart120.userData.cartVisual.casterYawGroups[0].userData.smoothedSwivelYaw;
    expect(yaw120).toBeCloseTo(yaw60, 5);
  });

  it("cartRaveGltf bounds check is not guarded by boolean optional chaining", () => {
    const src = readFileSync(new URL("../../src/carts/cartRaveGltf.js", import.meta.url), "utf8");
    expect(src).not.toContain("obj.isMesh?.geometry");
    expect(src).toContain("if (!obj?.isMesh || !obj.geometry) return null;");
  });
});
