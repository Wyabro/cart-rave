import { Object3D, Scene } from "three";
import { CONFIG } from "../../src/config.js";
import { initRamBoostStreaks, spawnRamBoostIgnitionBurst, getRamBoostStreaks,
  updateRamBoostStreaks } from "../../src/effects/ramBoostStreaks.js";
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
