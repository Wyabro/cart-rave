import { Object3D, Scene } from "three";
import { CONFIG } from "../../src/config.js";
import { initRamBoostStreaks, spawnRamBoostIgnitionBurst, getRamBoostStreaks,
  tickRamBoostStreakSpawners, updateRamBoostStreaks } from "../../src/effects/ramBoostStreaks.js";
import { describe, expect, it } from "vitest";
import { boostChargeProgress01 } from "../../src/carts/cartThemes.js";

function booster(charged = true) {
  return { mesh: new Object3D(), cartColor: 0xff00ff, nitroStreakCharged: charged,
    boostChargeMultiplier: charged ? 1 : .3, ramBoostActiveUntilMs: 800 };
}

function tick(carts, now) {
  tickRamBoostStreakSpawners(carts, now, 1 / 60);
  updateRamBoostStreaks(now);
}

it("pools one particle mesh per cart for eight simultaneous powered releases", () => {
  const scene = new Scene();
  initRamBoostStreaks(scene, CONFIG.cart.ramBoost);
  const carts = Array.from({ length: 8 }, () => booster());
  const pool = getRamBoostStreaks();
  const fire = () => carts.forEach(cart => spawnRamBoostIgnitionBurst(cart, 50, .7, true));
  fire();
  tick(carts, 200);
  expect(pool).toHaveLength(8);
  expect(scene.children).toHaveLength(8);
  const seen = new Set(pool.map(s => s.mesh));
  expect(seen.size).toBe(8);
  updateRamBoostStreaks(800);
  updateRamBoostStreaks(1000);
  expect(pool).toHaveLength(0);
  expect(scene.children).toHaveLength(0);
  fire();
  expect(pool.every(s => seen.has(s.mesh))).toBe(true);
});

it.each([false, true])("emits straight lines and dashes behind the rendered bumper (charged %s)", charged => {
  const cart = booster(charged);
  const rb = CONFIG.cart.ramBoost;
  initRamBoostStreaks(new Scene(), { ...rb, streakMaxActive: 80 });
  tick([cart], 0);
  const [s] = getRamBoostStreaks();
  expect(s.material.opacity).toBe(0);
  expect(s.group.position.z).toBeGreaterThan(CONFIG.cart.size.z / 2);
  expect(s.group.position.x).toBe(0);
  expect(s.accent.g > .7 && s.accent.b < .1).toBe(charged);
  tick([cart], 400);
  const p = s.positions;
  const z = [], lengths = [], widths = [];
  for (let i = 4; i < s.count; i += 8) {
    const start = (p.getZ(i) + p.getZ(i + 1)) / 2;
    const end = (p.getZ(i + 2) + p.getZ(i + 3)) / 2;
    const root = Math.abs(p.getX(i) + p.getX(i + 1));
    const tip = Math.abs(p.getX(i + 2) + p.getX(i + 3));
    expect(start).toBeGreaterThanOrEqual(-.00001);
    expect(tip).toBeGreaterThan(root);
    z.push(end);
    lengths.push(end - start);
    widths.push(p.getX(i + 3) - p.getX(i + 2));
  }
  expect(lengths.filter(x => x < .3).length).toBeGreaterThan(8);
  expect(lengths.filter(x => x > 1).length).toBeGreaterThan(3);
  expect(Math.max(...widths)).toBeGreaterThan(4 * Math.min(...widths));
  expect(Math.max(...z)).toBeGreaterThan(charged ? 3.1 : 2.3);
  expect(Math.max(...z)).toBeLessThanOrEqual(charged ? 3.56 : 2.8);
  cart.mesh.position.x = 10;
  cart.mesh.rotation.y = Math.PI / 2;
  tick([cart], 430);
  expect(s.group.position.x).toBeGreaterThan(11);
  expect(s.group.position.z).toBeCloseTo(0);
  tick([cart], 800);
  tick([cart], 890);
  expect(s.material.opacity).toBeGreaterThan(0);
  expect(s.material.opacity).toBeLessThan(.5);
  tick([cart], 990);
  expect(s.group.parent).toBeNull();
});

it("tapers the neon trails, fades their edges and keeps the dashes square", () => {
  const cart = booster();
  initRamBoostStreaks(new Scene(), { ...CONFIG.cart.ramBoost, streakMaxActive: 80 });
  tick([cart], 0);
  tick([cart], 400);
  const [{ positions: p, colors, count }] = getRamBoostStreaks();
  let trails = 0, dashes = 0;
  for (let i = 0; i < count; i += 8) {
    const startWidth = p.getX(i + 5) - p.getX(i + 4);
    const endWidth = p.getX(i + 7) - p.getX(i + 6);
    const length = p.getZ(i + 6) - p.getZ(i + 4);
    expect(p.getX(i + 1) - p.getX(i)).toBeGreaterThan(startWidth);
    expect(colors.getW(i)).toBe(0);
    expect(colors.getW(i + 4)).toBeGreaterThan(0);
    if (length > 1) {
      expect(endWidth).toBeLessThan(startWidth);
      expect(colors.getW(i + 6)).toBeLessThan(colors.getW(i + 4));
      trails++;
    } else if (length < .3 && Math.abs(startWidth - endWidth) < .00001) {
      dashes++;
    }
  }
  expect(trails).toBeGreaterThan(3);
  expect(dashes).toBeGreaterThan(5);
});

it.each([30, 48, 80])("keeps the rear fan balanced within a %i particle budget", limit => {
  const cart = booster();
  initRamBoostStreaks(new Scene(), { ...CONFIG.cart.ramBoost, streakMaxActive: limit });
  tick([cart], 0);
  const [s] = getRamBoostStreaks();
  const { positions, colors } = s;
  for (let ms = 165; ms < 800; ms += 17) {
    tick([cart], ms);
    expect(s.mesh.geometry.drawRange.count).toBe(s.count / 8 * 18);
    expect(s.count / 8).toBeLessThanOrEqual(limit);
    expect(s.count).toBeLessThanOrEqual(positions.count);
    expect(positions.array.every(Number.isFinite)).toBe(true);
    expect(colors.array.every(Number.isFinite)).toBe(true);
    const xs = Array.from({ length: s.count }, (_, i) => positions.getX(i));
    expect(Math.min(...xs)).toBeLessThan(-.6);
    expect(Math.max(...xs)).toBeGreaterThan(.6);
  }
  expect(s.mesh.geometry.attributes.position).toBe(positions);
});

it("moves the particles rearward at the same rate across different frame steps", () => {
  const cart = booster();
  function sample(dt) {
    initRamBoostStreaks(new Scene(), CONFIG.cart.ramBoost);
    tick([cart], 0);
    for (let ms = dt; ms < 500; ms += dt) tick([cart], ms);
    tick([cart], 500);
    const [s] = getRamBoostStreaks();
    const before = s.positions.array.slice(0, s.count * 3);
    tick([cart], 510);
    expect(s.positions.getZ(6)).toBeGreaterThan(before[6 * 3 + 2]);
    return before;
  }
  expect(sample(1000 / 30)).toEqual(sample(1000 / 144));
});

it("clears the fan on hide, shatter or round end", () => {
  const carts = [booster(), booster(), booster()];
  initRamBoostStreaks(new Scene(), CONFIG.cart.ramBoost);
  tick(carts, 0);
  carts[0].mesh.visible = false;
  carts[1].isShattering = true;
  tick(carts, 300);
  expect(getRamBoostStreaks()).toHaveLength(1);
  updateRamBoostStreaks(400, false);
  updateRamBoostStreaks(600, false);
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
