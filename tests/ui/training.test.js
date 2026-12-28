import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { describe, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { runFixedPhysicsStep } from "../../src/simulation.js";
import { advanceLesson, beginLesson, boostHint } from "../../src/ui/training/lessons.js";
import { createCourse } from "../../src/ui/training/course.js";

function course(index) {
  const state = beginLesson(index);
  const pos = { x: state.x, y: .37, z: state.z };
  const player = { body: { translation: () => ({ ...pos }), linvel: () => ({ x: 0, z: -15 }) } };
  const bot = { body: { translation: () => ({ y: -4 }) } };
  const step = (distance, offset = 0, now = 2000) => {
    pos.x = state.x + offset;
    pos.z = state.z - distance;
    return advanceLesson(state, player, bot, now, 1 / 60);
  };
  return { state, player, bot, step, pos };
}

describe("Sundial training", () => {
  it("keeps cleared gates after a miss and waits for a stop", () => {
    const { step, state, player } = course(0);
    expect(step(10)).toBeNull();
    expect(step(20, 6)).toBeNull();
    expect(step(30)).toBeNull();
    expect(state.cleared).toBe(1);
    step(20);
    expect(step(30)).toBeNull();
    player.body.linvel = () => ({ x: 0, z: 1 });
    expect(step(32)).toBe("passed");
  });

  it.each([[.3, 1], [1, .5]])("needs two launches of each kind in either order (%s then %s)", (first, second) => {
    const { step, state, player } = course(1);
    player.isChargingBoost = true;
    step(0);
    player.isChargingBoost = false;
    expect(step(0)).toBeNull();
    expect(state.tooQuick).toBe(true);
    expect(state).toMatchObject({ short: 0, full: 0 });
    const fire = (at, multiplier) => {
      Object.assign(player, { lastRamBoostTimeMs: at, ramBoostActiveUntilMs: at + 800, boostChargeMultiplier: multiplier });
      expect(step(1, 0, at)).toBeNull();
      expect(step(2, 0, at + 400)).toBeNull();
    };
    fire(3000, .75);
    expect(state).toMatchObject({ short: 0, full: 0 });
    fire(4000, first);
    fire(5000, second);
    expect(state).toMatchObject({ short: 1, full: 1 });
    expect(step(55, 0, 5900)).toBe("Off the deck");
    fire(6000, first);
    fire(7000, first);
    expect(state.short + state.full).toBe(3);
    fire(8000, second);
    expect(state).toMatchObject({ short: 2, full: 2 });
    expect(step(5, 0, 8450)).toBe("passed");
    expect(beginLesson(1)).toMatchObject({ short: 0, full: 0 });
  });

  it("explains cancelled and partial boosts before and after the short burst", () => {
    const { state, player } = course(1);
    expect(boostHint(state, player, false, 0)).toBe("Hold briefly, then release");
    state.tooQuick = true;
    expect(boostHint(state, player, false, 0)).toBe("Press a little longer, then release");
    player.boostChargeMultiplier = .7;
    expect(boostHint(state, player, true, 0)).toBe("Release sooner for a short burst");
    state.short = 2;
    expect(boostHint(state, player, true, 0)).toBe("Too early. Hold until it fires");
    expect(boostHint(state, player, false, 0)).toBe("Too quick. Hold until it fires");
    player.boostChargeMultiplier = .3;
    expect(boostHint(state, player, true, 0)).toBe("Next, hold for full boost");
  });

  it("coaches holding past the short window while a full boost is still needed", () => {
    const { state, player } = course(1);
    player.isChargingBoost = true;
    player.boostChargeStartedAtMs = 2000;
    expect(boostHint(state, player, false, 2225)).toBe("Release now");
    expect(boostHint(state, player, false, 3125)).toBe("Keep holding for full boost");
    state.full = 2;
    expect(boostHint(state, player, false, 3125)).toBe("Release sooner on the next try");
  });

  it.each([
    [1, 4, "Hold briefly"], [1, 5, "Hold briefly"], [1, 6, "Release now"],
    [1, 16, "Release now"], [1, 44, "Release now"], [1, 45, "Keep holding for full boost"],
    [0, 44, "Release now"], [0, 45, "Keep holding for full boost"],
  ])("matches the next physics release at steer %i after %i ticks", (steer, ticks, hint) => {
    const { state, player, bot } = course(1);
    const dt = CONFIG.fixedTimeStep;
    // Accumulate time as training does. A half-charge can be just above 0.5.
    let now = 2000;
    if (!steer) for (let i = 0; i < 180; i++) now += dt * 1000;
    Object.assign(player, { slotIndex: 0, humanDriver: true, lastHopAtMs: now, hopAwaitingLand: true,
      collider: { handle: 100 }, ramBoostActiveUntilMs: 0, boostCooldownUntilMs: 0 });
    Object.assign(player.body, {
      linvel: () => ({ x: 0, y: 6, z: -16 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      mass: () => 1, applyImpulse() {}, applyTorqueImpulse() {}, wakeUp() {},
    });
    function tick(nitro) {
      runFixedPhysicsStep({
        world: { step() {} }, eventQueue: { drainCollisionEvents() {} },
        allCarts: [player], localCart: player, isHost: true, dt, now,
        localInputOverride: { throttle: 1, steer, nitro },
      });
      advanceLesson(state, player, bot, now, dt);
    }
    tick(true);
    for (let i = 0; i < ticks; i++) {
      now += dt * 1000;
      tick(true);
    }
    expect(boostHint(state, player, false, now)).toBe(hint);
    now += dt * 1000;
    tick(false);
    expect(state.tooQuick).toBe(hint === "Hold briefly");
    expect(state.short).toBe(hint === "Release now" ? 1 : 0);
    if (state.short) expect(boostHint(state, player, true, now)).toBe("Short burst! One more");
  });

  it("asks for three hops and lets a missed bar be hopped on the way back", () => {
    const { step, state, player, pos } = course(2);
    pos.y = 1;
    expect(step(10)).toBeNull();
    expect(state.cleared).toBe(0);
    Object.assign(player, { hopAirborne: true, lastHopAtMs: 1000 });
    step(28.5);
    expect(step(47)).toBeNull();
    expect(state.cleared).toBe(1);
    player.lastHopAtMs = 2000;
    step(47);
    expect(state.bars).toEqual([10]);
    player.lastHopAtMs = 3000;
    expect(step(10)).toBe("passed");
    expect(state.cleared).toBe(3);
  });

  it("keeps free practice open without objectives", () => {
    const { step, state } = course(6);
    expect(state.gates).toEqual([]);
    expect(step(14)).toBeNull();
    expect(step(32)).toBeNull();
  });

  it("requires a ram and rejects a player fall", () => {
    const { step, bot } = course(3);
    expect(step(20)).toBeNull();
    bot.lastRamTimeMs = 1800;
    expect(step(35)).toBe("Off the deck");
    expect(step(21)).toBe("passed");
  });

  it("uses a real three-bag receipt and full load bonus", () => {
    const { step, state } = course(4);
    for (const d of [8, 16, 24]) step(d);
    expect(step(34)).toBe("passed");
    expect(state.rush.slots[0].receipt.points).toBe(4);
    const partial = course(4);
    partial.step(8);
    expect(partial.step(34)).toBeNull();
    partial.step(34);
    expect(partial.state.banked).toBe(1);
    partial.step(16);
    partial.step(24);
    expect(partial.step(34)).toBe("passed");
  });

  it("pauses outside Blue Light and awards only after 150 scoring ticks", () => {
    const { step, state } = course(5);
    for (let i = 0; i < 60; i++) step(16);
    const held = state.elapsed;
    for (let i = 0; i < 60; i++) step(2);
    expect(state.elapsed).toBe(held);
    for (let i = 0; i < 89; i++) expect(step(16)).toBeNull();
    expect(step(16)).toBe("passed");
  });

  it("disposes all 5 course geometries, 2 materials, and detaches the course group", () => {
    const scene = new T.Scene();
    const track = createCourse(scene);
    track.reset(beginLesson(0));
    expect(scene.children.length).toBe(1);

    const geometries = new Set();
    const materials = new Set();
    scene.traverse(obj => {
      if (obj instanceof T.Mesh) {
        geometries.add(obj.geometry);
        materials.add(obj.material);
      }
    });
    expect(geometries.size).toBe(5);
    expect(materials.size).toBe(2);

    const geoSpies = [...geometries].map(g => vi.spyOn(g, "dispose"));
    const matSpies = [...materials].map(m => vi.spyOn(m, "dispose"));

    track.dispose();
    expect(scene.children.length).toBe(0);
    for (const spy of geoSpies) expect(spy).toHaveBeenCalledOnce();
    for (const spy of matSpies) expect(spy).toHaveBeenCalledOnce();
  });

  it("cleans up GPU resources, Kevin's spare wheel material, and active audio on pagehide", () => {
    const src = readFileSync(resolve(process.cwd(), "src/ui/training/training.js"), "utf8");
    expect(src).toContain("function createWheelSwap(");
    expect(src).toContain("wheel.material = mismatched ? spare : original");
    expect(src).toContain("spare?.dispose()");
    expect(src).toContain("wheelSwap.set(copying)");

    const pagehideStart = src.indexOf('addEventListener("pagehide"');
    expect(pagehideStart).toBeGreaterThan(-1);
    const pagehideBlock = src.slice(pagehideStart, src.indexOf("});", pagehideStart) + 3);
    expect(pagehideBlock).toContain("sounds.forEach(sound => sound.pause())");
    expect(pagehideBlock).toContain("disposeCupActor(bot)");
    expect(pagehideBlock).toContain("clearCheckoutVisuals()");
    expect(pagehideBlock).toContain("course.dispose()");
    expect(pagehideBlock).toContain("wheelSwap.dispose()");
    expect(pagehideBlock).toContain("composer?.dispose?.()");
    expect(pagehideBlock).toContain("scene.environment?.dispose?.()");
    expect(pagehideBlock).toContain("disposeCartMeshResources(");
    expect(pagehideBlock).toContain("disposeContactShadow(");
    expect(src).toContain("if (unloaded)");
  });
});
