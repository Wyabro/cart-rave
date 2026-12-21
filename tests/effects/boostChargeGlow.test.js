import { Object3D, Scene } from "three";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { CONFIG } from "../../src/config.js";
import { initRamBoostStreaks, spawnRamBoostIgnitionBurst, getRamBoostStreaks,
  tickRamBoostStreakSpawners, updateRamBoostStreaks } from "../../src/effects/ramBoostStreaks.js";
import { describe, expect, it } from "vitest";
import { boostChargeProgress01 } from "../../src/carts/cartThemes.js";

it("keeps continuous trails but skips ignition with flashes off", () => {
  const previous = settingsStore.getState().impactFlashesEnabled;
  initRamBoostStreaks(new Scene(), CONFIG.cart.ramBoost);
  try {
    settingsStore.setState({ impactFlashesEnabled: false });
    const cart = booster(true);
    spawnRamBoostIgnitionBurst(cart, 0, 1, true);
    expect(getRamBoostStreaks()).toHaveLength(0);
    emit([cart], 0);
    expect(getRamBoostStreaks().length).toBeGreaterThan(0);
  } finally {
    settingsStore.setState({ impactFlashesEnabled: previous });
    updateRamBoostStreaks(5000);
  }
});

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

function booster(charged = false) {
  const mesh = new Object3D();
  mesh.position.y = CONFIG.cart.visualOffset;
  return { mesh, cartColor: 0xff00ff, nitroStreakCharged: charged,
    boostChargeMultiplier: charged ? 1 : .3, ramBoostActiveUntilMs: 1000 };
}

function emit(carts, now) {
  tickRamBoostStreakSpawners(carts, now, 1 / 60);
  updateRamBoostStreaks(now);
}

it("grows each streak away from the bumper and leaves it in place through turns", () => {
  const cart = booster();
  const rb = CONFIG.cart.ramBoost;
  initRamBoostStreaks(new Scene(), rb);
  emit([cart], 0);
  const [streak] = getRamBoostStreaks();
  const start = () => streak.group.position.z - streak.group.scale.y * .5;
  const z = CONFIG.cart.size.z * .5 + rb.streakRearClearanceM;
  expect(start()).toBeCloseTo(z);
  expect(streak.group.position.y).toBeCloseTo(rb.streakHeightM);
  expect(streak.group.scale.y).toBeLessThan(streak.length);
  cart.mesh.position.z -= 1;
  cart.mesh.rotation.y = Math.PI / 2;
  emit([cart], 50);
  expect(start()).toBeCloseTo(z);
  expect(streak.group.scale.y).toBeGreaterThan(streak.length);
  expect(getRamBoostStreaks().at(-1).group.position.x).toBeGreaterThan(1);
  const initial = streak.coreMat.uniforms.uOpacity.value;
  updateRamBoostStreaks(220);
  expect(streak.coreMat.uniforms.uOpacity.value).toBeLessThan(initial * .2);
  updateRamBoostStreaks(340);
  expect(getRamBoostStreaks()).toHaveLength(0);
});

it("spaces afterimages along the same path on fast frames and slow frames", () => {
  function sample(hz) {
    const cart = booster(true);
    initRamBoostStreaks(new Scene(), CONFIG.cart.ramBoost);
    for (let i = 0; i <= hz / 2; i++) {
      cart.mesh.position.z = -24 * i / hz;
      emit([cart], 1000 * i / hz);
    }
    return getRamBoostStreaks().map(s => [
      s.birthMs, s.group.position.x, +s.group.position.z.toFixed(5), s.coreMat.uniforms.uColor.value.getHex(),
    ]);
  }
  const slow = sample(20);
  expect(slow.length).toBeGreaterThan(5);
  expect(slow).toEqual(sample(144));
  expect(new Set(slow.map(s => s[3])).size).toBe(2);
});

it.each([30, 48, 80])("caps and cleans up simultaneous trails at %i streaks", limit => {
  const carts = Array.from({ length: 8 }, () => booster());
  const scene = new Scene();
  initRamBoostStreaks(scene, { ...CONFIG.cart.ramBoost, streakMaxActive: limit });
  for (let ms = 0; ms <= 500; ms += 20) {
    emit(carts, ms);
    expect(scene.children.length).toBeLessThanOrEqual(limit);
    expect(getRamBoostStreaks()).toHaveLength(scene.children.length);
  }
  expect(getRamBoostStreaks().every(s => s.coreMat.uniforms.uCharged.value === 0)).toBe(true);
  carts[0].mesh.visible = false;
  carts[1].isShattering = true;
  emit(carts, 520);
  expect(getRamBoostStreaks().some(s => s.cart === carts[0] || s.cart === carts[1])).toBe(false);
  updateRamBoostStreaks(540, false);
  expect(scene.children).toHaveLength(0);
  expect(getRamBoostStreaks()).toHaveLength(0);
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
