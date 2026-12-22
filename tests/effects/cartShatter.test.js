// cartShatter.test.js — SHATTER-GFX-1 unit checks for shader-crafted neon-plasma
// death explosions, velocity-aligned instanced sparks, sculpted cooling scrap,
// Cart Rave shaft flare + ricochet, Sundial waterline clamping, program warmup
// parity, and leak-free cleanup.

import { readFileSync } from "node:fs";
import * as THREE from "three";
import * as sceneApi from "../../src/scene.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  triggerCartShatter,
  isShatterAnimating,
  updateShatterEffect,
  cleanupShatter,
  setShatterEnvironment,
  installShatterProgramWarmup,
} from "../../src/cartShatter.js";
import { setWaterDeathEnvironment } from "../../src/effects/waterDeathFx.js";
import { setQualityTier, getQualityTier } from "../../src/utils/qualityMode.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

const shatterSrc = readFileSync(new URL("../../src/cartShatter.js", import.meta.url), "utf8");

it("retains only the frame selected for respawn and frees it on final cleanup", () => {
  const frame = new THREE.MeshBasicMaterial();
  const other = new THREE.MeshBasicMaterial();
  const release = vi.spyOn(frame, "dispose");
  const disposeOther = vi.spyOn(other, "dispose");
  const part = material => ({ mesh: { material }, sharedGeometry: true });
  const cart = { _shatterState: { parts: [part(frame), part(other)] } };
  cleanupShatter(cart, null, { retainFrame: frame });
  expect(release).not.toHaveBeenCalled();
  expect(disposeOther).toHaveBeenCalledTimes(1);
  cart._shatterState = { parts: [part(frame)] };
  cleanupShatter(cart, null);
  expect(release).toHaveBeenCalledTimes(1);
});

/** Minimal 2D canvas stub so procedural explosion texture builders run in Node Vitest. */
function installCanvasStub() {
  const prevDoc = globalThis.document;
  const noopGrad = { addColorStop() {} };
  const makeCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    createRadialGradient: () => noopGrad,
    createLinearGradient: () => noopGrad,
    clearRect() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
  });
  // @ts-expect-error minimal test DOM stub
  globalThis.document = {
    createElement: (tag) => {
      if (tag === "canvas") {
        return { width: 0, height: 0, getContext: () => makeCtx() };
      }
      return {};
    },
  };
  return () => {
    globalThis.document = prevDoc;
  };
}

/** Build a minimal cart entity with both shared and per-instance parts. */
function makeMockCart(x = 0, y = 0, z = 0) {
  const root = new THREE.Group();
  root.position.set(x, y, z);

  const perInstanceGeo = new THREE.BoxGeometry(0.4, 0.3, 0.5);
  const perInstanceMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6 });
  const bodyMesh = new THREE.Mesh(perInstanceGeo, perInstanceMat);
  bodyMesh.position.set(0, 0.2, 0);
  root.add(bodyMesh);

  const sharedGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.1, 8);
  const sharedMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
  sharedMat.userData.isSharedMaterial = true;
  const wheelMesh = new THREE.Mesh(sharedGeo, sharedMat);
  wheelMesh.userData.isSharedGeometry = true;
  wheelMesh.position.set(0.35, -0.1, 0.35);
  root.add(wheelMesh);

  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial(),
  );

  return {
    cart: {
      slotIndex: 0,
      mesh: root,
      contactShadow,
      isShattering: false,
      _shatterState: null,
      _shatterDeathPos: null,
    },
    perInstanceGeo,
    perInstanceMat,
    sharedGeo,
    sharedMat,
  };
}

/** Assert every vertex position & normal in a geometry is finite. */
function expectFiniteGeometry(geo, label) {
  const pos = geo.getAttribute("position");
  expect(pos, `${label} missing position`).toBeDefined();
  expect(pos.count, `${label} empty position`).toBeGreaterThan(0);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i)), `${label} pos.x[${i}]`).toBe(true);
    expect(Number.isFinite(pos.getY(i)), `${label} pos.y[${i}]`).toBe(true);
    expect(Number.isFinite(pos.getZ(i)), `${label} pos.z[${i}]`).toBe(true);
  }
  const norm = geo.getAttribute("normal");
  if (norm) {
    for (let i = 0; i < norm.count; i += 1) {
      expect(Number.isFinite(norm.getX(i)), `${label} norm.x[${i}]`).toBe(true);
      expect(Number.isFinite(norm.getY(i)), `${label} norm.y[${i}]`).toBe(true);
      expect(Number.isFinite(norm.getZ(i)), `${label} norm.z[${i}]`).toBe(true);
    }
  }
}

describe("Cart death shatter explosion VFX (SHATTER-GFX-1)", () => {
  /** @type {THREE.Scene} */
  let scene;
  /** @type {(() => void) | null} */
  let restoreDoc = null;
  /** @type {"high" | "medium" | "low"} */
  let prevTier = "high";

  beforeEach(() => {
    restoreDoc = installCanvasStub();
    prevTier = getQualityTier();
    setQualityTier("high");
    setShatterEnvironment(null);
    setWaterDeathEnvironment(null);
    scene = new THREE.Scene();
  });

  afterEach(() => {
    setShatterEnvironment(null);
    setWaterDeathEnvironment(null);
    setQualityTier(prevTier);
    if (restoreDoc) {
      restoreDoc();
      restoreDoc = null;
    }
  });

  it("keeps shared geometry on a nested GLTF mount", () => {
    const { cart, perInstanceGeo } = makeMockCart();
    const mount = new THREE.Group();
    mount.userData.isRaveGltf = true;
    mount.add(cart.mesh.children[0]);
    cart.mesh.add(mount);
    const dispose = vi.spyOn(perInstanceGeo, "dispose");
    triggerCartShatter(cart, scene);
    cleanupShatter(cart, scene);
    expect(dispose).not.toHaveBeenCalled();
  });

  it("scales Medium and fades the blast before the cart timer ends", () => {
    setQualityTier("medium");
    setShatterEnvironment({ wallR: 44, topY: 0, arenaTheme: "classicRecord" });
    const { cart } = makeMockCart(12, -8, 4);
    triggerCartShatter(cart, scene);
    const ex = cart._shatterState.explosion;
    expect(ex.rings).toHaveLength(2);
    expect(ex.sparkMesh.count).toBe(24);
    expect(ex.smokes).toHaveLength(10);
    updateShatterEffect(cart, .016, ex.startMs + 960);
    expect(ex.group.visible).toBe(false);
    expect(ex.neonRodMat.opacity).toBe(0);
    expect(ex.scrapBarMat.opacity).toBe(0);
    expect(isShatterAnimating(cart, ex.startMs + 1199)).toBe(true);
    expect(isShatterAnimating(cart, ex.startMs + 1200)).toBe(false);
    // Subtraction rounds this exact deadline down to 1199.9999999999995 ms.
    ex.startMs = 2896.123456;
    expect(isShatterAnimating(cart, ex.startMs + 1200)).toBe(false);
    cleanupShatter(cart, scene);
  });

  it("suppresses both flashes and shaft light for reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    try {
      setShatterEnvironment({ wallR: 44, topY: 0 });
      const { cart } = makeMockCart(12, -8, 4);
      triggerCartShatter(cart, scene);
      const ex = cart._shatterState.explosion;
      updateShatterEffect(cart, .016, ex.startMs + 95);
      expect(ex.flashMat.opacity).toBe(0);
      expect(ex.flash2Mat.opacity).toBe(0);
      expect(ex.shaftFlareMat.uniforms.uIntensity.value).toBe(0);
      cleanupShatter(cart, scene);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("preserves intact podium poses when a flipped cart breaks apart", () => {
    const { cart } = makeMockCart(19, 5, -32);
    cart.mesh.rotation.set(.3, 1.7, Math.PI);
    scene.add(cart.mesh);
    const wheel = cart.mesh.children[1];
    const original = wheel.position.clone();
    triggerCartShatter(cart, scene);
    const part = cart._shatterState.parts.find(p => p.mesh === wheel);
    updateShatterEffect(cart, .1, cart._shatterState.explosion.startMs + 100);
    expect(wheel.position.distanceTo(original)).toBeGreaterThan(10);
    expect(new THREE.Vector3().setFromMatrixPosition(part.cartMatrix).distanceTo(original)).toBeLessThan(1e-6);
    cleanupShatter(cart, scene);
  });

  it("fades close flashes using the world camera and restores the full distant effect", () => {
    const { cart } = makeMockCart(5, 2, -4);
    scene.add(cart.mesh);
    triggerCartShatter(cart, scene, 0xff2bd6);
    const ex = cart._shatterState.explosion;
    const rig = new THREE.Group();
    rig.position.copy(ex.group.position);
    const camera = new THREE.PerspectiveCamera();
    rig.add(camera);
    const sample = distance => {
      camera.position.z = distance;
      updateShatterEffect(cart, 0, ex.startMs + 40, camera);
      return [ex.flashMat.opacity, ex.coreMat.uniforms.uOpacity.value,
        ex.glowMat.uniforms.uOpacity.value, ex.rings[0].mat.uniforms.uIntensity.value,
        ex.sparkMat.opacity, ex.haloMat.opacity, ex.neonRodMat.opacity,
        ex.embers.geometry.attributes.color.getW(0)];
    };
    const far = sample(8);
    expect(far.every(v => v > 0)).toBe(true);
    expect(sample(0)).toEqual(far.map(() => 0));
    expect(sample(2).every((v, i) => v > 0 && v < far[i])).toBe(true);
    expect(sample(6)).toEqual(far);
    cleanupShatter(cart, scene);
  });

  it("suppresses both starbursts when impact flashes are off", () => {
    const { cart } = makeMockCart();
    scene.add(cart.mesh);
    triggerCartShatter(cart, scene);
    const ex = cart._shatterState.explosion;
    const previous = settingsStore.getState().impactFlashesEnabled;
    try {
      settingsStore.setState({ impactFlashesEnabled: false });
      updateShatterEffect(cart, 0, ex.startMs + 130);
      expect(ex.flashMat.opacity).toBe(0);
      expect(ex.flash2Mat.opacity).toBe(0);
    } finally {
      settingsStore.setState({ impactFlashesEnabled: previous });
      cleanupShatter(cart, scene);
    }
  });

  it("spawns shader plasma fireball, multi-axis shockwaves, velocity sparks, and sculpted scrap on High", () => {
    const { cart } = makeMockCart(1, 2, -1);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0xff2bd6);

    expect(cart.isShattering).toBe(true);
    expect(cart.mesh.visible).toBe(false);
    expect(cart.contactShadow.visible).toBe(false);
    expect(cart._shatterState).toBeTruthy();

    const ex = cart._shatterState.explosion;
    // * Plasma core & outer shell share one ShaderMaterial program archetype (toneMapped: false).
    expect(ex.coreMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(ex.glowMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(ex.coreMat.toneMapped).toBe(false);
    expect(ex.glowMat.toneMapped).toBe(false);
    expect(ex.coreMat.vertexShader).toBe(ex.glowMat.vertexShader);
    expect(ex.coreMat.fragmentShader).toBe(ex.glowMat.fragmentShader);
    expect(ex.coreMat.uniforms.uShellMode.value).toBe(0);
    expect(ex.glowMat.uniforms.uShellMode.value).toBe(1);

    // * Multi-axis shockwaves: 3 rings on High including angled 3D ring.
    expect(ex.rings.length).toBe(3);
    expect(ex.rings[0].mat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(ex.rings[0].mat.toneMapped).toBe(false);
    expect(Math.abs(ex.rings[1].mesh.rotation.x - (-Math.PI / 2))).toBeGreaterThan(0.2);

    // * Velocity-aligned instanced sparks + sculpted scrap bars + broken neon rods.
    expect(ex.sparkMesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(ex.sparkMesh.count).toBe(36);
    expect(ex.sparkMesh.instanceColor).toBeTruthy();
    expectFiniteGeometry(ex.sparkMesh.geometry, "sparkNeedle");

    expect(ex.scrapBarMesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(ex.scrapBarMesh.count).toBe(10);
    expectFiniteGeometry(ex.scrapBarMesh.geometry, "scrapBar");

    expect(ex.neonRodMesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(ex.neonRodMesh.count).toBe(8);
    expectFiniteGeometry(ex.neonRodMesh.geometry, "neonRod");

    // * Dual-tone smoke plumes (dark soot + inner neon vapor).
    expect(ex.smokes.length).toBe(14);
    const hasNormalSoot = ex.smokes.some((s) => !s.additive);
    const hasAdditiveGlow = ex.smokes.some((s) => s.additive);
    expect(hasNormalSoot).toBe(true);
    expect(hasAdditiveGlow).toBe(true);

    // * Legacy debug aliases preserved.
    expect(ex.ringMesh).toBe(ex.rings[0].mesh);
    expect(ex.ringMat).toBe(ex.rings[0].mat);

    cleanupShatter(cart, scene);
  });

  it("scales counts cleanly on Low quality tier and skips angled rings & shaft flare", () => {
    setQualityTier("low");
    setShatterEnvironment({ wallR: 5.5, topY: 0 });
    const { cart } = makeMockCart(0.5, -2.5, 0.5);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0x00e5ff);
    const ex = cart._shatterState.explosion;

    expect(ex.rings.length).toBe(1);
    expect(ex.sparkMesh.count).toBe(14);
    expect(ex.scrapBarMesh.count).toBe(4);
    expect(ex.neonRodMesh.count).toBe(3);
    expect(ex.smokes.length).toBe(6);
    expect(ex.shaftFlareMesh).toBeNull();

    cleanupShatter(cart, scene);
  });

  it("animates smoothly from 0 to durationMs without NaN matrices or positions", () => {
    const { cart } = makeMockCart(0, 1, 0);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0xff9a00);
    const ex = cart._shatterState.explosion;
    const t0 = ex.startMs;

    expect(isShatterAnimating(cart, t0 + 100)).toBe(true);

    // * Step through the full lifecycle at 60Hz-ish intervals.
    for (let ms = 16; ms <= ex.durationMs + 50; ms += 64) {
      updateShatterEffect(cart, 0.016, t0 + ms);
    }

    expect(isShatterAnimating(cart, t0 + ex.durationMs + 10)).toBe(false);
    expect(ex.coreMat.uniforms.uProgress.value).toBe(1);
    expect(ex.glowMat.uniforms.uProgress.value).toBe(1);

    const m = new THREE.Matrix4();
    for (let i = 0; i < ex.sparkMesh.count; i += 1) {
      ex.sparkMesh.getMatrixAt(i, m);
      for (const el of m.elements) expect(Number.isFinite(el)).toBe(true);
    }
    for (let i = 0; i < ex.scrapBarMesh.count; i += 1) {
      ex.scrapBarMesh.getMatrixAt(i, m);
      for (const el of m.elements) expect(Number.isFinite(el)).toBe(true);
    }
    for (const part of cart._shatterState.parts) {
      expect(Number.isFinite(part.mesh.position.x)).toBe(true);
      expect(Number.isFinite(part.mesh.position.y)).toBe(true);
      expect(Number.isFinite(part.mesh.position.z)).toBe(true);
    }

    cleanupShatter(cart, scene);
  });

  it("spawns Cart Rave shaft-wall neon flare inside the pit and ricochets parts + sparks off wallR", () => {
    setShatterEnvironment({ wallR: 5.5, topY: 0 });
    const { cart } = makeMockCart(2.0, -3.0, 0.5);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0x39ff14);
    const ex = cart._shatterState.explosion;

    // * Inside the shaft on High -> shaft neon bounce sleeve spawns, clamped below topY.
    expect(ex.shaftFlareMesh).toBeInstanceOf(THREE.Mesh);
    expect(ex.shaftFlareMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(ex.shaftFlareMat.side).toBe(THREE.BackSide);
    expect(ex.shaftFlareMat.toneMapped).toBe(false);

    // * Drive a spark & detached part outward across wallR to assert ricochet keeps them inside.
    cart._shatterState.parts[0].mesh.position.set(5.45, -3.0, 0);
    cart._shatterState.parts[0].vel.set(12, 0, 0);
    ex.sparkItems[0].x = 3.45; // originX=2.0 -> worldX=5.45
    ex.sparkItems[0].y = 0;
    ex.sparkItems[0].z = -0.5; // originZ=0.5 -> worldZ=0
    ex.sparkItems[0].vx = 14;
    ex.sparkItems[0].vy = 0;
    ex.sparkItems[0].vz = 0;

    updateShatterEffect(cart, 0.05, ex.startMs + 50);

    expect(Math.hypot(cart._shatterState.parts[0].mesh.position.x, cart._shatterState.parts[0].mesh.position.z))
      .toBeLessThanOrEqual(5.5);
    expect(cart._shatterState.parts[0].vel.x).toBeLessThan(0);
    expect(Math.hypot(ex.originX + ex.sparkItems[0].x, ex.originZ + ex.sparkItems[0].z))
      .toBeLessThanOrEqual(5.5);
    expect(ex.sparkItems[0].vx).toBeLessThan(0);
    expect(ex.shaftFlareMat.uniforms.uIntensity.value).toBeGreaterThan(0);

    cleanupShatter(cart, scene);
  });

  it("skips shaft-wall flare when cart explodes outside the shaft perimeter", () => {
    setShatterEnvironment({ wallR: 5.5, topY: 0 });
    const { cart } = makeMockCart(24, -4, 0);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0x00e5ff);
    expect(cart._shatterState.explosion.shaftFlareMesh).toBeNull();

    cleanupShatter(cart, scene);
  });

  it("clamps underwater explosions to the Sundial waterline", () => {
    setWaterDeathEnvironment({ scene, waterY: -2.0 });
    const { cart } = makeMockCart(8, -5.0, -3);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0xff2bd6);
    const ex = cart._shatterState.explosion;
    expect(ex.group.position.y).toBeCloseTo(-1.92, 4);
    const state = cart._shatterState;
    expect(cart._shatterDeathPos.y).toBe(-5);
    expect(state.parts.every(p => p.mesh.position.y > -2 && p.vel.y > 0)).toBe(true);
    const budget = state.impacts;
    for (let i = 1; i <= 70; i++) updateShatterEffect(cart, 1/60, ex.startMs + i*1000/60);
    expect(state.impacts).toBeLessThan(budget);
    expect(scene.getObjectByName("waterSecondarySplashPool")).toBeDefined();

    cleanupShatter(cart, scene);
  });

  it("cleanupShatter disposes per-instance resources and preserves shared cart assets", () => {
    const { cart, perInstanceGeo, perInstanceMat, sharedGeo, sharedMat } = makeMockCart(0, 0, 0);
    scene.add(cart.mesh);

    const perGeoSpy = vi.spyOn(perInstanceGeo, "dispose");
    const perMatSpy = vi.spyOn(perInstanceMat, "dispose");
    const sharedGeoSpy = vi.spyOn(sharedGeo, "dispose");
    const sharedMatSpy = vi.spyOn(sharedMat, "dispose");

    triggerCartShatter(cart, scene, 0xff2bd6);
    const ex = cart._shatterState.explosion;
    const coreMatSpy = vi.spyOn(ex.coreMat, "dispose");
    const sparkMatSpy = vi.spyOn(ex.sparkMat, "dispose");
    const ringMatSpy = vi.spyOn(ex.rings[0].mat, "dispose");

    cleanupShatter(cart, scene);

    expect(cart.isShattering).toBe(false);
    expect(cart._shatterState).toBeNull();
    expect(cart._shatterDeathPos).toBeNull();
    expect(cart.mesh.visible).toBe(true);
    expect(cart.contactShadow.visible).toBe(true);
    expect(ex.group.parent).toBeNull();

    expect(perGeoSpy).toHaveBeenCalledTimes(1);
    expect(perMatSpy).toHaveBeenCalledTimes(1);
    expect(sharedGeoSpy).not.toHaveBeenCalled();
    expect(sharedMatSpy).not.toHaveBeenCalled();
    expect(coreMatSpy).toHaveBeenCalledTimes(1);
    expect(sparkMatSpy).toHaveBeenCalledTimes(1);
    expect(ringMatSpy).toHaveBeenCalledTimes(1);
  });

  it("uploads billboard buffers only when particles are present", () => {
    const { cart } = makeMockCart();
    triggerCartShatter(cart, scene);
    const ex = cart._shatterState.explosion;
    for (const p of [...ex.smokes, ...ex.arenaPlumes]) p.delayMs = 100;
    const versions = () => [ex.soot, ex.glow].flatMap(batch =>
      ["puff", "spin", "color"].map(key => batch.geometry.attributes[key].version));
    const initial = versions();
    updateShatterEffect(cart, .016, ex.startMs + 10);
    expect(ex.soot.visible || ex.glow.visible).toBe(false);
    expect(versions()).toEqual(initial);
    updateShatterEffect(cart, .016, ex.startMs + 200);
    expect(ex.soot.visible && ex.glow.visible).toBe(true);
    expect(versions()).toEqual(initial.map(v => v + 1));
    cleanupShatter(cart, scene);
  });

  it.each([960, 120])("hides all Sudden Death parts after the last frame at %i ms", last => {
    const { cart } = makeMockCart();
    triggerCartShatter(cart, scene);
    const ex = cart._shatterState.explosion;
    const { parts } = cart._shatterState;
    expect(parts.length).toBeGreaterThan(0);
    expect(updateShatterEffect(cart, .016, ex.startMs + last)).toBe(true);
    expect(ex.group.visible).toBe(last < 960);
    expect(parts.some(part => part.mesh.visible)).toBe(true);
    expect(updateShatterEffect(cart, .016, ex.startMs + 1300)).toBe(false);
    expect(parts.every(part => !part.mesh.visible)).toBe(true);
    expect(ex.group.visible).toBe(false);
    expect(cart.mesh.visible).toBe(false);
    cleanupShatter(cart, scene);
  });

  it("retires the old backend without disposing an active slot early", async () => {
    installShatterProgramWarmup(scene);
    const { cart } = makeMockCart();
    triggerCartShatter(cart, scene);
    const old = cart._shatterState.explosion;
    const dispose = vi.spyOn(old.coreMat, "dispose");
    const tsl = await import("../../src/webgpu/cartRaveTsl.js");
    const backend = vi.spyOn(sceneApi, "getWebGpuTsl").mockReturnValue(tsl);
    try {
      installShatterProgramWarmup(scene);
      expect(dispose).not.toHaveBeenCalled();
      const other = makeMockCart().cart;
      triggerCartShatter(other, scene);
      expect(other._shatterState.explosion.embers.material.isSpriteNodeMaterial).toBe(true);
      cleanupShatter(other, scene);
      cleanupShatter(cart, scene);
      expect(dispose).toHaveBeenCalledOnce();
    } finally {
      backend.mockRestore();
    }
  });

  it("reuses five warmed blasts without stealing an active slot on overflow", () => {
    setShatterEnvironment({ wallR: 44, topY: 0 });
    installShatterProgramWarmup(scene);
    const warm = scene.getObjectByName("shatterProgramWarmup");
    const groups = [...warm.children];
    const carts = Array.from({ length: 6 }, () => makeMockCart(12, -8, 4).cart);
    for (const cart of carts) triggerCartShatter(cart, scene, 0xff0000);
    const blasts = carts.map(c => c._shatterState.explosion);
    expect(new Set(blasts.map(e => e.group)).size).toBe(6);
    expect(blasts.slice(0, 5).every(e => groups.includes(e.group))).toBe(true);
    const release = vi.spyOn(blasts[0].coreMat, "dispose");
    const overflow = vi.spyOn(blasts[5].coreMat, "dispose");
    cleanupShatter(carts[5], scene);
    expect(overflow).toHaveBeenCalledOnce();
    expect(blasts[0].group.parent).toBe(scene);
    cleanupShatter(carts[0], scene);
    expect(release).not.toHaveBeenCalled();
    const next = makeMockCart(70, 2, 1).cart;
    triggerCartShatter(next, scene, 0x00ff00);
    const ex = next._shatterState.explosion;
    expect(ex.coreMat).toBe(blasts[0].coreMat);
    expect(ex.coreMat.uniforms.uNeonColor.value.getHex()).toBe(0x00ff00);
    expect(ex.shaftFlareMesh).toBeNull();
    expect(blasts[0].shaftFlareMesh.visible).toBe(false);
    expect(ex.sparkMesh).toBe(blasts[0].sparkMesh);
    for (const cart of carts) cleanupShatter(cart, scene);
    expect(ex.group.parent).toBe(scene);
    cleanupShatter(next, scene);
    setQualityTier("medium");
    installShatterProgramWarmup(scene);
    expect(release).toHaveBeenCalledOnce();
  });

  it("installShatterProgramWarmup anchors every shader & instanced archetype idempotently", () => {
    installShatterProgramWarmup(scene);
    const warmup = scene.getObjectByName("shatterProgramWarmup");
    expect(warmup).toBeTruthy();
    expect(warmup?.visible).toBe(false);

    let shaderCount = 0;
    let instancedCount = 0;
    let spriteCount = 0;
    warmup?.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        instancedCount += 1;
        expect(obj.instanceColor).toBeTruthy();
      } else if (obj instanceof THREE.Sprite) {
        spriteCount += 1;
      } else if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        shaderCount += 1;
      }
    });
    expect(shaderCount).toBe(5 * 5); // two fireballs and three rings per slot
    expect(instancedCount).toBe(5 * 3);
    expect(spriteCount).toBe(5 * 2);

    const childCountBefore = scene.children.length;
    installShatterProgramWarmup(scene);
    expect(scene.children.length).toBe(childCountBefore);
  });

  it("source avoids dynamic PointLight shader recompiles and guards GLSL pow() bases", () => {
    expect(shatterSrc).not.toMatch(/new\s+THREE\.PointLight\s*\(/);
    // * Every pow() inside GLSL must clamp its base with max(..., 1e-5) to prevent ANGLE NaNs.
    const glslBlocks = shatterSrc.match(/\/\*\s*glsl\s*\*\/\s*`[\s\S]*?`/g) || [];
    expect(glslBlocks.length).toBeGreaterThanOrEqual(6);
    for (const block of glslBlocks) {
      const powCalls = block.match(/pow\s*\([^)]+\)/g) || [];
      for (const call of powCalls) {
        expect(call).toMatch(/pow\s*\(\s*max\s*\(/);
      }
    }
  });

  it("spawns Cart Rave pit-shaft updraft club-haze plumes and buoyant ember lift inside shaft", () => {
    setShatterEnvironment({ wallR: 44.3, topY: 0, arenaTheme: "classicRecord" });
    const { cart } = makeMockCart(12, -8, 4);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0xff2bd6);
    const ex = cart._shatterState.explosion;
    expect(ex.arenaTheme).toBe("classicRecord");
    expect(ex.arenaPlumes.length).toBe(8);
    expect(ex.emberBuoyancy).toBeGreaterThan(4);
    expect(ex.arenaPlumes[0].vy).toBeGreaterThan(4);

    updateShatterEffect(cart, 0.05, ex.startMs + 200);
    expect(ex.embers.material.map).not.toBe(ex.glow.material.map);
    expect(ex.embers.geometry.instanceCount).toBe(16);
    expect(ex.soot.geometry.instanceCount + ex.glow.geometry.instanceCount).toBe(20);
    for (const batch of [ex.soot, ex.glow, ex.embers]) {
      expect(batch.geometry.isInstancedBufferGeometry).toBe(true);
      expect(batch.material.vertexColors).toBe(true);
      for (const attr of Object.values(batch.geometry.attributes)) {
        expect(attr.array.every(Number.isFinite)).toBe(true);
      }
    }
    const camera = new THREE.PerspectiveCamera();
    camera.position.copy(ex.group.position);
    updateShatterEffect(cart, 0, ex.startMs + 200, camera);
    const glow = ex.glow.geometry;
    for (let i = 0; i < glow.instanceCount; i++) expect(glow.attributes.color.getW(i)).toBe(0);
    expect(ex.soot.geometry.attributes.color.getW(0)).toBeGreaterThan(0);
    expect(ex.arenaPlumes[0].position.y).toBeGreaterThan(0.2);

    cleanupShatter(cart, scene);
  });

  it("spawns Storerooms fluorescent dust billows and fluttering acoustic-tile chips", () => {
    setShatterEnvironment({ arenaTheme: "backrooms" });
    const { cart } = makeMockCart(0, -4, 0);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0x00e5ff);
    const ex = cart._shatterState.explosion;
    expect(ex.arenaTheme).toBe("backrooms");
    expect(ex.arenaPlumes.length).toBe(7);
    expect(ex.tileChipMesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(ex.tileChipMesh.count).toBe(12);
    expect(ex.tileChipMesh.instanceColor).toBeTruthy();

    updateShatterEffect(cart, 0.05, ex.startMs + 240);
    const m = new THREE.Matrix4();
    ex.tileChipMesh.getMatrixAt(0, m);
    for (const el of m.elements) expect(Number.isFinite(el)).toBe(true);

    const tileMatSpy = vi.spyOn(ex.tileChipMat, "dispose");
    cleanupShatter(cart, scene);
    expect(tileMatSpy).toHaveBeenCalledTimes(1);
  });

  it("spawns Night Shift crosswind shear and skyline vapor wisps", () => {
    setShatterEnvironment({ arenaTheme: "rooftop" });
    const { cart } = makeMockCart(0, -3, 0);
    scene.add(cart.mesh);

    triggerCartShatter(cart, scene, 0x39ff14);
    const ex = cart._shatterState.explosion;
    expect(ex.arenaTheme).toBe("rooftop");
    expect(Math.hypot(ex.windX, ex.windZ)).toBeGreaterThan(4);
    expect(ex.arenaPlumes.length).toBe(7);

    updateShatterEffect(cart, 0.05, ex.startMs + 220);
    expect(Number.isFinite(ex.arenaPlumes[0].position.x)).toBe(true);

    cleanupShatter(cart, scene);
  });
});
