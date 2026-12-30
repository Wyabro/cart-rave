// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Mesh } from "three";
import { createEarlFight, knockLine, lit, reachOf, wayAround } from "../../src/modes/earlFight.js";
import { goalFor, nextCamera } from "../../src/modes/earlDisplay.js";
import { createEarlKit, createNightRig, createSecurityCamera, EARL_PHASES, getEarlScale } from "../../src/modes/earlRig.js";
import { bossSpawns } from "../../src/modes/bossRound.js";

const DT = 1/60;

/** Bodies that stay where the test puts them. */
function roof(phase = 1, difficulty = "medium") {
  const fight = createEarlFight(phase, difficulty);
  const cart = (x, z, yaw = 0) => {
    const pos = { x, y: .4, z }, vel = { x: 0, y: 0, z: 0 }, turn = { yaw };
    return {
      pos, vel, turn, ramBoostActiveUntilMs: 0, pendingRam: null,
      body: {
        translation: () => pos, linvel: () => vel, mass: () => 2, applyImpulse: vi.fn(),
        rotation: () => ({ x: 0, y: Math.sin(turn.yaw/2), z: 0, w: Math.cos(turn.yaw/2) }),
      },
    };
  };
  // He faces -Z. The player starts behind him, in the dark.
  const carts = [cart(8, 12), cart(8, 0)], [hero, earl] = carts;
  const recover = vi.fn();
  const tick = (n = 1) => { for (let i = 0; i < n; i++) fight.step(carts, DT, -2, recover); };
  const until = (test, limit = 1500) => {
    for (let i = 0; i < limit && !test(); i++) tick();
    expect(test()).toBeTruthy();
  };
  /** A real run-up toward him, then the contact the simulation reports. */
  const hit = (speed = 20) => {
    const dx = earl.pos.x-hero.pos.x, dz = earl.pos.z-hero.pos.z, d = Math.hypot(dx, dz);
    hero.vel.x = dx/d*speed;
    hero.vel.z = dz/d*speed;
    tick();
    fight.ram(1);
    hero.vel.x = hero.vel.z = 0;
  };
  // He comes straight back at anyone he can reach. Get behind the far stage,
  // wait him out, then line up again from the dark.
  const hide = () => {
    const next = hero.pos.x === 8 ? 26 : 8;
    Object.assign(hero.pos, { x: -31, z: 19 });
    until(() => fight.dark === 0);
    tick(110);
    Object.assign(hero.pos, { x: next, z: 12 });
  };
  return { fight, carts, hero, earl, recover, tick, until, hit, hide };
}

describe("Officer Earl · live host rules", () => {
  it("lights what is in front and leaves a shadow behind a stage", () => {
    const beam = { x: 0, z: 10, yaw: Math.PI/2, half: .4, range: 40 };
    expect(lit(beam, { x: -10, y: .4, z: 10 })).toBe(true);
    expect(lit(beam, { x: 10, y: .4, z: 10 })).toBe(false);
    expect(lit(beam, { x: -30, y: .4, z: 10 })).toBe(false); // behind the west stage
    expect(lit(beam, { x: -10, y: 5, z: 10 })).toBe(false); // over his head
    expect(reachOf(beam, beam.yaw)).toBeCloseTo(24, 1);
    const way = wayAround({ x: -14, z: 10 }, { x: -31, z: 10 });
    expect(way && Math.abs(way.z-10)).toBeGreaterThan(5);
  });

  it.each([["easy", 2], ["medium", 3], ["hard", 3]])("takes ambushes, not nudges, on %s", (difficulty, strikes) => {
    const { fight, tick, hit, hide } = roof(1, difficulty);
    expect(fight.strikes).toBe(strikes);
    tick(5);
    hit(4);
    expect(fight.strikes).toBe(strikes);
    for (let left = strikes-1; left >= 0; left--) {
      hit();
      if (left) {
        expect(fight.strikes).toBe(left);
        expect(fight.lastHit).toBe("ambush");
        // A second bump inside the recovery does nothing.
        hit();
        expect(fight.strikes).toBe(left);
        hide();
      }
    }
    expect(fight.phase).toBe(2);
    expect(fight.cameras).toHaveLength(2);
    expect(fight.alarms).toBe(0);
  });

  it("shrugs off a hit he saw coming, and calls it in", () => {
    const { fight, hero, until, hit } = roof();
    hero.pos.z = -10; // straight ahead, in the beam
    until(() => fight.alarms === 1);
    expect(fight.line.text).toBe("Stop right there!");
    hit();
    expect(fight.strikes).toBe(3);
    expect(fight.cues).toContain("block");
    expect(hero.body.applyImpulse).toHaveBeenCalled();
  });

  it("is winded after a charge misses, and that opens him", () => {
    const { fight, hero, until, hit } = roof(1, "easy");
    hero.pos.z = -10;
    until(() => fight.move === "rush");
    hero.pos.x = 16;
    until(() => fight.move === "winded");
    expect(fight.isOpen()).toBe(true);
    hit();
    expect(fight.strikes).toBe(1);
    expect(fight.lastHit).toBe("open");
  });

  it("comes straight back at a player who hits him and stays in reach", () => {
    const { fight, hero, hit, until } = roof(1, "easy");
    hit();
    expect(fight.strikes).toBe(1);
    hero.pos.z = 14; // still in the open, a few meters off
    until(() => fight.move === "rush", 420);
    expect(fight.alarms).toBe(0); // he never needed to spot him
  });

  it("ignores engine noise during the opening grace period", () => {
    const { hero, earl, tick, fight } = roof();
    earl.vel.x = 3; // keep the stationary test body out of reverse recovery
    hero.vel.x = 24;
    tick(89);
    hero.vel.x = 0;
    tick(20);
    expect(fight.move).toBe("patrol");
  });

  it.each(["fall", "phase"])("forgets earlier engine noise after a %s", transition => {
    const { hero, earl, tick, fight, hit } = roof();
    earl.vel.x = 3;
    tick(91);
    hero.vel.x = 24;
    tick(55); // just below the hearing threshold
    hero.vel.x = 0;
    if (transition === "fall") {
      earl.pos.y = -3;
      tick();
      earl.pos.y = .4;
      tick(96);
    } else {
      fight.strikes = 1;
      hit();
      expect(fight.phase).toBe(2);
      tick(168);
    }
    hero.vel.x = 24;
    tick(50); // insufficient noise on its own
    expect(fight.move).toBe("patrol");
  });

  it("hears a cart racing around him, and never one that waits", () => {
    const loud = roof(1, "easy");
    loud.hero.vel.x = 20; // the test body stays put, the engine does not
    loud.until(() => loud.fight.move === "wind", 240);
    const still = roof(1, "easy");
    still.tick(240);
    expect(still.fight.move).toBe("patrol");
  });

  it("asks for the cameras by count, points at the nearest, then asks for the hit", () => {
    const { fight, hero, tick } = roof(2, "easy");
    expect(goalFor(fight)).toBe("Smash the security cameras · 0/2");
    const [first, second] = fight.cameras;
    expect(nextCamera(fight, first)).toBe(first);
    tick(90);
    for (const [camera, left, goal] of [[first, second, "Smash the security cameras · 1/2"], [second, null, "Cameras down. Ram him from the dark"]]) {
      Object.assign(hero.pos, { x: camera.x, z: camera.z });
      hero.vel.x = 9;
      tick();
      hero.vel.x = 0;
      expect(goalFor(fight)).toBe(goal);
      expect(nextCamera(fight, hero.pos)).toBe(left);
    }
  });

  it("covers him with two cameras until both are broken", () => {
    const { fight, hero, tick, hit, hide } = roof(2);
    tick(90);
    hit();
    expect(fight.phase).toBe(2);
    expect(fight.line.text).toBe("The cameras saw that.");
    for (const camera of fight.cameras) {
      Object.assign(hero.pos, { x: camera.x, z: camera.z });
      hero.vel.x = 9;
      tick();
      expect(camera.broken).toBe(true);
      hero.vel.x = 0;
    }
    expect(fight.ownCamera).toBe(false);
    hero.pos.x = 8;
    hide();
    hit();
    expect(fight.phase).toBe(3);
    expect(fight.vulnerable).toBe(true);
  });

  it("remembers when he drove through his own camera", () => {
    const { fight, hero, earl, tick, until } = roof(2);
    tick(90);
    hero.pos.z = -10;
    until(() => fight.move === "rush");
    const camera = fight.cameras[0];
    Object.assign(earl.pos, { x: camera.x, z: camera.z });
    tick();
    expect(fight.ownCamera).toBe(true);
    expect(fight.isOpen()).toBe(true);
    expect(fight.line.text).toBe("That one was already broken.");
  });

  it("wins only on a fall the player caused, with both stamps on the record", () => {
    const { fight, earl, hit, tick, recover } = roof(3);
    tick(120);
    earl.pos.y = -3;
    tick();
    expect(fight.terminal).toBeNull();
    expect(recover).toHaveBeenCalledOnce();
    earl.pos.y = .4;
    tick(110);
    hit();
    expect(fight.creditUntil).toBeGreaterThan(fight.time);
    earl.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({ won: true, clean: fight.alarms === 0, trick: false });
  });

  it("slides just as far from a side hit, and glances past a stage", () => {
    const { earl, tick, hit } = roof(3);
    tick(100);
    hit();
    const push = earl.body.applyImpulse;
    push.mockClear();
    tick(); // grip has already eaten all of his speed
    const [{ x, z }] = push.mock.lastCall;
    expect(Math.hypot(x, z)).toBeGreaterThan(5);
    earl.vel.x = x*20;
    earl.vel.z = z*20;
    push.mockClear();
    tick();
    expect(push).not.toHaveBeenCalled(); // already fast enough

    const clear = knockLine({ x:0, z:15 }, 0, 1);
    expect(clear.x).toBeCloseTo(0);
    expect(clear.z).toBeCloseTo(1);
    const bent = knockLine({ x:10, z:3 }, 1, .1); // straight at the east stage
    expect(bent.z).toBeGreaterThan(.4);
    expect(Math.hypot(bent.x, bent.z)).toBeCloseTo(1);
  });

  it("returns a unit knockLine vector when Earl is within 1.9 m of a stage", () => {
    // East stage spans x: 24..36, z: -11..11 — x=23 lies inside the 1.9 m pad.
    const nearEast = knockLine({ x: 23, z: 0 }, 3, 4);
    expect(Math.hypot(nearEast.x, nearEast.z)).toBeCloseTo(1, 6);
    expect(nearEast.x).toBeCloseTo(0.6, 6);
    expect(nearEast.z).toBeCloseTo(0.8, 6);

    // West stage spans x: -36..-24, z: -11..11 — x=-23 lies inside the 1.9 m pad.
    const nearWest = knockLine({ x: -23, z: 0 }, -0.1, 0.2);
    expect(Math.hypot(nearWest.x, nearWest.z)).toBeCloseTo(1, 6);
    expect(nearWest.x).toBeCloseTo(-0.1 / Math.hypot(0.1, 0.2), 6);
    expect(nearWest.z).toBeCloseTo(0.2 / Math.hypot(0.1, 0.2), 6);

    // Phase 3 slide() impulse must not scale up by the unnormalized cart separation.
    const { hero, earl, tick, hit } = roof(3);
    earl.pos.x = 23;
    earl.pos.z = 0;
    hero.pos.x = 14.5;
    hero.pos.z = 0;
    tick(100);
    hit();
    const push = earl.body.applyImpulse;
    push.mockClear();
    tick();
    const [{ x, z }] = push.mock.lastCall;
    // clamp(short, 0, 4) * mass(2) <= 8 N·s for a unit direction vector.
    expect(Math.hypot(x, z)).toBeLessThanOrEqual(8.01);
    expect(Math.hypot(x, z)).toBeGreaterThan(5);
  });

  it("lets a hit during a stun pass without a block", () => {
    const { fight, hero, hit, hide, tick } = roof(1, "easy");
    hit();
    hide();
    hit();
    expect(fight.phase).toBe(2);
    tick(76); // past the hit cooldown, still inside the stun
    expect(fight.time).toBeLessThan(fight.stunUntil);
    const cues = fight.cues.length, misses = fight.misses;
    hero.body.applyImpulse.mockClear();
    hit();
    expect(fight.cues).toHaveLength(cues);
    expect(fight.misses).toBe(misses);
    expect(hero.body.applyImpulse).not.toHaveBeenCalled();
  });

  it("credits the knockout when both carts go over the edge", () => {
    const { fight, hero, earl, hit, tick } = roof(3);
    tick(110);
    hit();
    earl.pos.y = -1.5;
    expect(fight.isFalling()).toBe(true);
    hero.pos.y = -3;
    tick();
    expect(fight.terminal).toBeNull();
    earl.pos.y = -3;
    tick();
    expect(fight.terminal?.won).toBe(true);
  });

  it("ends the attempt when the player falls", () => {
    const { fight, hero, tick } = roof(3);
    hero.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({ won: false, clean: false, trick: false });
  });

  it("resets exposure and grants brief grace when a windup aborts behind an AC vent", () => {
    const { fight, hero, earl, until, tick } = roof(1, "medium");
    hero.pos.z = -10;
    until(() => fight.move === "wind");
    const alarmsBefore = fight.alarms;
    // Place the central AC vent (0, 0) between Earl and the player: still visible in the
    // light cone (vents are low), but blocked for a charge so the windup must abort.
    earl.pos.x = 0;
    earl.pos.z = 6;
    earl.turn.yaw = 0;
    hero.pos.x = 0;
    hero.pos.z = -6;
    until(() => fight.move === "search");
    expect(fight.exposure).toBe(0);
    expect(fight.axis.boostCancel).toBe(true);
    expect(fight.alarms).toBe(alarmsBefore);
    // Remaining inside his beam across the vent during the grace window must not re-alarm.
    tick(15);
    expect(fight.alarms).toBe(alarmsBefore);
    expect(fight.exposure).toBe(0);
  });

  it("cancels boost instead of firing nitro if Earl falls or is stunned during windup", () => {
    const falling = roof(1, "medium");
    falling.hero.pos.z = -10;
    falling.until(() => falling.fight.move === "wind");
    falling.tick(); // actively holding boost inside wind
    expect(falling.fight.axis.boostHeld).toBe(true);
    expect(falling.fight.axis.boostCancel).toBe(false);
    falling.earl.pos.y = -0.3;
    falling.tick();
    expect(falling.fight.axis.boostHeld).toBe(false);
    expect(falling.fight.axis.boostCancel).toBe(true);

    const stunned = roof(1, "medium");
    stunned.hero.pos.z = -10;
    stunned.until(() => stunned.fight.move === "wind");
    stunned.tick(); // actively holding boost inside wind
    expect(stunned.fight.axis.boostHeld).toBe(true);
    expect(stunned.fight.axis.boostCancel).toBe(false);
    stunned.fight.stunUntil = stunned.fight.time + 1;
    stunned.tick();
    expect(stunned.fight.axis.boostHeld).toBe(false);
    expect(stunned.fight.axis.boostCancel).toBe(true);
  });

  it("keeps isFalling true on a simultaneous Phase 3 ring-out while Earl is outside the roof footprint", () => {
    const { fight, hero, earl, hit, tick } = roof(3);
    tick(110);
    hit();
    // Past the +X roof edge (36.5 m) and flying outward, before y drops below -1.
    earl.pos.x = 37;
    earl.pos.y = 0.2;
    earl.pos.z = 0;
    earl.vel.x = 12;
    earl.vel.y = 0;
    expect(fight.isFalling()).toBe(true);
    // Player crosses fallY first — must not end as a loss while Earl is doomed.
    hero.pos.y = -3;
    tick();
    expect(fight.terminal).toBeNull();

    // Outside -Z edge and already dropping downward also counts as falling.
    earl.pos.x = 0;
    earl.pos.z = -37;
    earl.pos.y = -0.2;
    earl.vel.x = 0;
    earl.vel.z = 0;
    earl.vel.y = -1.5;
    expect(fight.isFalling()).toBe(true);

    // Moving strictly back onto the roof without dropping is not yet doomed.
    earl.pos.x = 37;
    earl.pos.z = 0;
    earl.pos.y = 0.3;
    earl.vel.x = -5;
    earl.vel.y = 0;
    expect(fight.isFalling()).toBe(false);

    // Once Earl crosses fallY, the player's win is credited.
    earl.pos.y = -3;
    tick();
    expect(fight.terminal?.won).toBe(true);
  });

  it("spawns both carts on open roof with his back turned", () => {
    const { spawnForSlot, spawnYawForSlot } = bossSpawns("earl");
    const hero = spawnForSlot(0), earl = spawnForSlot(1);
    expect(Math.hypot(hero.x-earl.x, hero.z-earl.z)).toBeGreaterThan(20);
    const yaw = spawnYawForSlot(1);
    expect((hero.x-earl.x)*-Math.sin(yaw) + (hero.z-earl.z)*-Math.cos(yaw)).toBeLessThan(0);
  });

  it("caps both clash rebounds on victim 0 and clears player rebound before an armored block launch on victim 1", () => {
    // victim === 0 during an armored rush: both player pendingRam and Earl's counter pendingRam are capped.
    const rushCase = roof(1, "medium");
    rushCase.hero.pos.z = -10;
    rushCase.until(() => rushCase.fight.move === "rush");
    rushCase.hero.vel.z = 16;
    rushCase.earl.vel.z = -16;
    rushCase.tick();
    rushCase.hero.pendingRam = { impulse: { x: 0, y: 0, z: -40 }, moment: 10 };
    rushCase.earl.pendingRam = { impulse: { x: 0, y: 0, z: 40 }, moment: 10 };
    rushCase.fight.ram(0);
    expect(Math.hypot(rushCase.hero.pendingRam.impulse.x, rushCase.hero.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(8.8);
    expect(Math.hypot(rushCase.earl.pendingRam.impulse.x, rushCase.earl.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(5.01);

    // victim === 1 while Earl is armored (in the light): clear hero.pendingRam before launch() so impulses never stack.
    const blockCase = roof(1, "medium");
    blockCase.hero.pos.z = -10;
    blockCase.until(() => blockCase.fight.alarms === 1);
    blockCase.hero.vel.z = 20;
    blockCase.tick();
    blockCase.hero.pendingRam = { impulse: { x: 0, y: 0, z: -40 }, moment: 10 };
    blockCase.earl.pendingRam = { impulse: { x: 0, y: 0, z: 40 }, moment: 10 };
    blockCase.hero.body.applyImpulse.mockClear();
    blockCase.fight.ram(1);
    expect(blockCase.hero.pendingRam).toBeNull();
    expect(blockCase.hero.body.applyImpulse).toHaveBeenCalledOnce();
    expect(Math.hypot(blockCase.earl.pendingRam.impulse.x, blockCase.earl.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(5.01);

    // victim === 1 on a valid strike: cap hero's counter pendingRam by Earl's safe player slam cap.
    const openCase = roof(1, "medium");
    openCase.tick(5);
    openCase.hero.vel.z = -20;
    openCase.tick();
    openCase.hero.pendingRam = { impulse: { x: 0, y: 0, z: 40 }, moment: 10 };
    openCase.earl.pendingRam = { impulse: { x: 0, y: 0, z: -40 }, moment: 10 };
    openCase.fight.ram(1);
    expect(Math.hypot(openCase.hero.pendingRam.impulse.x, openCase.hero.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(5.5);
    expect(Math.hypot(openCase.earl.pendingRam.impulse.x, openCase.earl.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(13.01);
  });
});

describe("Officer Earl's equipment", () => {
  afterEach(() => vi.restoreAllMocks());

  it("swells into each phase and settles on its size", () => {
    expect(getEarlScale(1)).toBe(EARL_PHASES[1].scale);
    for (const phase of [2, 3]) {
      expect(getEarlScale(phase, 0)).toBeCloseTo(EARL_PHASES[phase-1].scale, 6);
      expect(Math.max(...[.2, .3, .4, .5].map(t => getEarlScale(phase, t)))).toBeGreaterThan(EARL_PHASES[phase].scale);
      expect(getEarlScale(phase, 2)).toBe(EARL_PHASES[phase].scale);
      expect(getEarlScale(phase, 0, true)).toBe(EARL_PHASES[phase].scale);
    }
  });

  it("builds the tripod and the Code Brown rig, then frees every mesh", () => {
    const tools = createEarlKit();
    const camera = createSecurityCamera(tools.kit), rig = createNightRig(tools.kit);
    expect(rig.group.visible).toBe(false);
    rig.pose(1, .5);
    expect(rig.group.visible).toBe(true);
    const meshes = [];
    for (const root of [camera.root, rig.group]) root.traverse(o => { if (o instanceof Mesh) meshes.push(o); });
    expect(meshes.length).toBeGreaterThanOrEqual(9);
    const freed = meshes.map(m => vi.spyOn(m.geometry, "dispose"));
    for (const { geometry } of meshes) {
      geometry.computeBoundingSphere();
      expect(geometry.boundingSphere.radius).toBeGreaterThan(0);
    }
    tools.dispose();
    for (const spy of freed) expect(spy).toHaveBeenCalled();
  });
});
