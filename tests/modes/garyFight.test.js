import { describe, expect, it, vi } from "vitest";
import { createGaryFight } from "../../src/modes/garyFight.js";

function arena(phase = 1, difficulty = "medium") {
  const fight = createGaryFight(phase, difficulty);
  const cart = z => {
    const pos = { x:10, y:.38, z };
    const vel = { x:0, y:0, z:0 };
    return {
      pos, vel,
      body: {
        translation:() => pos, linvel:() => vel,
        rotation:() => ({ x:0, y:1, z:0, w:0 }), mass:() => 2,
        applyImpulse:vi.fn(),
      },
    };
  };
  const carts = [cart(12),cart(-9)];
  const recover = vi.fn();
  const tick = (frames=1) => {
    for (let i=0;i<frames;i++) fight.step(carts, 1/60, -2, recover);
  };
  const until = test => {
    for (let i=0;i<600 && !test();i++) tick();
    expect(test()).toBeTruthy();
  };
  return { fight, hero:carts[0], boss:carts[1], recover, tick, until };
}

describe("Gary · live host rules", () => {
  it.each(["easy", "medium", "hard"])("teaches a return, breaks both crates and credits the final banana on %s", difficulty => {
    const { fight, hero, boss, tick, until } = arena(1,difficulty);
    fight.ram(1);
    expect(fight.phase).toBe(1);
    until(()=>fight.shot);
    expect(fight.shot.left).toBeGreaterThan(1);
    expect(hero.body.applyImpulse).not.toHaveBeenCalled();
    hero.vel.z = -7;
    until(()=>fight.shot?.returned);
    until(()=>fight.phase === 2);
    tick(68);
    fight.ram(0);
    expect(fight.plates).toBe(2);
    fight.ram(1);
    fight.ram(1);
    expect(fight.plates).toBe(1);
    until(()=>fight.phase === 3);
    expect(fight.vulnerable).toBe(false);
    until(()=>fight.vent);
    hero.pos.x += 9;
    until(()=>fight.vulnerable);
    expect(hero.body.applyImpulse).not.toHaveBeenCalled();
    hero.pos.x -= 9;
    until(()=>fight.lastHit === "banana");
    expect(boss.body.applyImpulse).toHaveBeenCalledTimes(1);
    boss.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({won:true,bananaKO:true});
    hero.pos.y = -5;
    tick(90);
    expect(fight.terminal).toEqual({won:true,bananaKO:true});
  });

  it("penalizes stationary contact and permits a side dodge after the tell locks", () => {
    const { fight, hero, until, tick } = arena();
    until(()=>fight.shot?.left === 0);
    hero.pos.x += 6;
    tick(90);
    expect(hero.body.applyImpulse).not.toHaveBeenCalled();
    until(()=>!fight.shot);
    until(()=>hero.body.applyImpulse.mock.calls.length);
    expect(fight.phase).toBe(1);
  });

  it("does not fire through the central filing cabinets", () => {
    const { fight, hero, boss, until } = arena();
    hero.pos.x = boss.pos.x = 0;
    hero.vel.z = -12;
    until(()=>fight.feedback.includes("furniture"));
    expect(fight.phase).toBe(1);
    expect(fight.shot).toBeNull();
  });

  it("resets an armored fall and an uncredited fall without skipping phases", () => {
    for (const phase of [1,2,3]) {
      const { fight, boss, tick, recover, until } = arena(phase);
      if (phase === 3) until(()=>fight.vulnerable);
      boss.pos.y = -5;
      tick();
      expect(recover).toHaveBeenCalledTimes(1);
      expect(fight.phase).toBe(phase);
      expect(fight.terminal).toBeNull();
    }
  });

  it("warns before refrigeration, shoves once, and credits an ordinary final ram", () => {
    const { fight, hero, boss, until, tick } = arena(3);
    until(()=>fight.vent);
    expect(fight.vent.at-fight.time).toBeGreaterThan(1);
    fight.ram(1);
    expect(fight.lastHit).toBe("");
    until(()=>fight.vent?.burst);
    tick(10);
    expect(hero.body.applyImpulse).toHaveBeenCalledTimes(1);
    fight.ram(1);
    boss.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({won:true,bananaKO:false});
  });

  it("requires the player to survive and guards missing slots", () => {
    const { fight, hero, boss, tick, until } = arena(3);
    fight.step([],1/60,-2,vi.fn());
    expect(fight.time).toBe(0);
    until(()=>fight.vulnerable);
    fight.ram(1);
    hero.pos.y = boss.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({won:false,bananaKO:false});
  });
});
