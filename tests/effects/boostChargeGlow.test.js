import { updateBoostRush, prepareBoostRush } from "../../src/effects/boostRush.js";
import { Object3D, PerspectiveCamera, Scene } from "three";
import { CONFIG } from "../../src/config.js";
import { initRamBoostStreaks, spawnRamBoostIgnitionBurst, getRamBoostStreaks,
  tickRamBoostStreakSpawners, updateRamBoostStreaks } from "../../src/effects/ramBoostStreaks.js";
import { describe, expect, it } from "vitest";
import { boostChargeProgress01 } from "../../src/carts/cartThemes.js";

it("fans out immediately and reuses streaks for eight simultaneous powered releases", () => {
  const scene = new Scene();
  initRamBoostStreaks(scene, CONFIG.cart.ramBoost);
  const carts = Array.from({ length: 8 }, () => ({ body: {}, mesh: new Object3D(), cartColor: 0xff00ff }));
  const pool = getRamBoostStreaks();
  const fire = () => carts.forEach(cart => spawnRamBoostIgnitionBurst(cart, 50, 0.7, true));
  fire();
  expect(pool).toHaveLength(Math.min(40, CONFIG.cart.ramBoost.streakMaxActive));
  expect(new Set(pool.slice(-5).map(s => s.group.position.x)).size).toBe(5);
  const seen = new Set(pool);
  updateRamBoostStreaks(5000);
  expect(pool).toHaveLength(0);
  fire();
  expect(pool.every(s => seen.has(s))).toBe(true);
  updateRamBoostStreaks(5000);
});

it.each([false, true])("keeps two arcs on the rendered pose through the boost (charged %s)", charged => {
  const mesh = new Object3D();
  const cart = { mesh, cartColor: 0xff00ff, nitroStreakCharged: charged,
    boostChargeMultiplier: charged ? 1 : 0.3, ramBoostActiveUntilMs: 800 };
  initRamBoostStreaks(new Scene(), CONFIG.cart.ramBoost);
  const pool = getRamBoostStreaks();
  const tick = now => {
    tickRamBoostStreakSpawners([cart], now, 1 / 60);
    updateRamBoostStreaks(now);
  };
  tick(0);
  const [left, right] = pool;
  expect(left.group.position.x).toBe(-right.group.position.x);
  expect(left.group.position.z).toBeGreaterThan(CONFIG.cart.size.z / 2);
  expect(left.coreMat.uniforms.uOpacity.value).toBe(0);
  const accent = right.coreMat.uniforms.uAccent.value.getHex();
  expect(accent === CONFIG.cart.ramBoost.streakChargedGoldHex).toBe(charged);
  mesh.position.x = 10;
  mesh.rotation.y = Math.PI / 2;
  for (let ms = 10; ms <= 800; ms += 10) tick(ms);
  expect(pool).toHaveLength(2);
  expect(pool[0]).toBe(left);
  expect(left.group.position.x).toBeGreaterThan(11);
  expect(left.coreMat.uniforms.uTravel.value).toBeGreaterThan(0);
  expect(left.glowMat.uniforms.uTravel.value).toBe(left.coreMat.uniforms.uTravel.value);
  const length = left.group.scale.z;
  expect(length).toBeGreaterThan(2);
  tick(890);
  expect(left.group.scale.z).toBeLessThan(length);
  expect(left.coreMat.uniforms.uOpacity.value).toBeGreaterThan(0);
  tick(990);
  expect(pool).toHaveLength(0);
  expect(left.group.parent).toBeNull();
});

it("preserves live pairs at the Low cap and drops them on shatter or hide", () => {
  initRamBoostStreaks(new Scene(), { ...CONFIG.cart.ramBoost, streakMaxActive: 30 });
  const carts = Array.from({ length: 8 }, () => ({
    mesh: new Object3D(), cartColor: 0xff00ff, ramBoostActiveUntilMs: 1000,
  }));
  const pool = getRamBoostStreaks();
  for (const c of carts) spawnRamBoostIgnitionBurst(c, 0, 1, true);
  tickRamBoostStreakSpawners(carts, 0, 1 / 60);
  expect(pool).toHaveLength(30);
  updateRamBoostStreaks(300);
  for (const c of carts) expect(pool.filter(s => s.cart === c)).toHaveLength(2);
  carts[0].mesh.visible = false;
  carts[1].isShattering = true;
  updateRamBoostStreaks(350);
  expect(pool).toHaveLength(12);
  updateRamBoostStreaks(400, false);
  updateRamBoostStreaks(600, false);
  expect(pool).toHaveLength(0);
});

it.each([16 / 9, 4 / 3, 21 / 9])("keeps speed strokes at the sides and fades before expiry at aspect %f", aspect => {
  const scene = new Scene();
  const cam = new PerspectiveCamera(55, aspect);
  cam.position.set(0, 3, 9);
  cam.lookAt(0, 1, 0);
  const cart = { mesh: new Object3D(), ramBoostActiveUntilMs: 1000, nitroStreakCharged: true };
  prepareBoostRush(scene);
  const rush = scene.getObjectByName("boostRush");
  expect(rush.visible).toBe(false);
  updateBoostRush(scene, cam, cart, 0, false);
  expect(rush.material.opacity).toBe(0);
  const { position, color } = rush.geometry.attributes;
  for (let now = 100; now <= 800; now += 50) {
    updateBoostRush(scene, cam, cart, now, false);
    expect(rush.material.opacity).toBe(1);
    expect(rush.geometry.drawRange.count).toBe(position.count);
    expect(position.array.every(Number.isFinite)).toBe(true);
    expect(color.array.every(Number.isFinite)).toBe(true);
    // The first 17 strokes on each side are peripheral. The rest are wheel sparks.
    for (const start of [0, position.count / 2]) {
      const x = Array.from({ length: 17 * 6 }, (_, i) => Math.abs(position.getX(start + i)));
      expect(Math.min(...x)).toBeGreaterThan(.63 * aspect);
    }
  }
  updateBoostRush(scene, cam, cart, 925, false);
  expect(rush.material.opacity).toBeCloseTo(.5);
  updateBoostRush(scene, cam, cart, 1000, false);
  expect(rush.visible).toBe(false);
  expect(rush.geometry.attributes.position).toBe(position);
});

it("hides speed lines for comfort mode, spectator handoff and hidden carts", () => {
  const scene = new Scene();
  const cam = new PerspectiveCamera();
  const cart = { mesh: new Object3D(), ramBoostActiveUntilMs: 1000 };
  updateBoostRush(scene, cam, cart, 0, false);
  const rush = scene.getObjectByName("boostRush");
  expect(rush.visible).toBe(true);
  updateBoostRush(scene, cam, cart, 100, true);
  expect(rush.visible).toBe(false);
  updateBoostRush(scene, cam, cart, 200, false);
  expect(rush.material.opacity).toBe(0);
  updateBoostRush(scene, cam, null, 300, false);
  expect(rush.visible).toBe(false);
  cam.userData.followState = { falling: true };
  updateBoostRush(scene, cam, cart, 310, false);
  expect(rush.visible).toBe(false);
  cam.userData.followState.falling = false;
  cam.userData.deathState = {};
  updateBoostRush(scene, cam, cart, 320, false);
  expect(rush.visible).toBe(false);
  cam.userData.deathState = null;
  cart.mesh.visible = false;
  updateBoostRush(scene, cam, cart, 400, false);
  expect(rush.visible).toBe(false);
});

describe("boostChargeProgress01", () => {
  it("returns 0 when not charging", () => {
    expect(boostChargeProgress01(false, 1000, 2000, 1500)).toBe(0);
  });

  it("returns 0 at charge start", () => {
    expect(boostChargeProgress01(true, 1000, 1000, 1500)).toBe(0);
  });

  it("returns mid progress during charge", () => {
    expect(boostChargeProgress01(true, 1000, 1750, 1500)).toBeCloseTo(0.5, 5);
  });

  it("clamps at 1 after full charge time", () => {
    expect(boostChargeProgress01(true, 1000, 3000, 1500)).toBe(1);
  });

  it("handles missing/zero charge duration", () => {
    expect(boostChargeProgress01(true, 0, 750, 0)).toBe(0.5);
  });
});
