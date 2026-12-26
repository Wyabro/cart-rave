import { describe, expect, it, vi } from "vitest";
import { createGaryFight } from "../../src/modes/garyFight.js";

function arena(phase = 1, difficulty = "medium") {
  const fight = createGaryFight(phase, difficulty);
  const cart = z => {
    const pos = { x:10, y:.38, z };
    const vel = { x:0, y:0, z:0 };
    return {
      pos, vel, ramBoostActiveUntilMs:0, pendingRam:null,
      body: {
        translation:() => pos, linvel:() => vel,
        rotation:() => ({ x:0, y:1, z:0, w:0 }), mass:() => 2,
        applyImpulse:vi.fn(),
      },
    };
  };
  const carts = [cart(12),cart(-9)];
  const [hero, boss] = carts;
  const recover = vi.fn();
  const tick = (frames=1) => {
    for (let i=0;i<frames;i++) fight.step(carts, 1/60, -2, recover);
  };
  const until = test => {
    for (let i=0;i<1200 && !test();i++) tick();
    expect(test()).toBeTruthy();
  };
  // A proper run-up, then the contact the simulation would report.
  const ram = (speed = -24) => {
    hero.vel.z = speed;
    tick();
    fight.ram(1);
    hero.vel.z = 0;
  };
  // Move clear, wait for a banana, then drive into it.
  const returnBanana = () => {
    until(()=>fight.shots.some(s=>!s.returned));
    hero.vel.z = -9;
    until(()=>fight.shots.some(s=>s.returned));
    hero.vel.z = 0;
    until(()=>!fight.shots.some(s=>s.returned));
  };
  return { fight, hero, boss, carts, recover, tick, until, ram, returnBanana };
}

describe("Gary · live host rules", () => {
  it.each(["easy", "medium", "hard"])("needs a return and a hit, both crates and a credited banana on %s", difficulty => {
    const { fight, hero, boss, tick, until, ram, returnBanana } = arena(1,difficulty);
    // On his feet he shrugs off any ram, and the player bounces.
    for (const speed of [-12,-24]) {
      ram(speed);
      tick(60);
      expect(fight.isOpen()).toBe(false);
      expect(fight.strikes).toBe(fight.level.strikes);
    }
    expect(fight.cues.filter(cue=>cue === "shrug")).toHaveLength(2);
    expect(fight.line.text).toBe("Do not squeeze the management.");
    expect(hero.body.applyImpulse).toHaveBeenCalled();
    for (let i=fight.strikes; i>0; i--) {
      expect(fight.strikes).toBe(i);
      returnBanana();
      if (i === fight.level.strikes) expect(fight.line.text).toBe("Returns require a receipt!");
      expect(fight.isOpen()).toBe(true);
      ram();
    }
    expect(fight.phase).toBe(2);

    tick(80);
    fight.ram(0);
    expect(fight.plates).toBe(2);
    ram();
    fight.ram(1);
    expect(fight.plates).toBe(1);
    expect(fight.lastPlateBreakSide).toBe("right");
    tick(150);
    ram();
    expect(fight.phase).toBe(3);
    tick(25);
    expect(fight.line.text).toBe("I HAVE GIVEN THIS COMPANY THE BEST SIX MONTHS OF MY LIFE!");
    expect(fight.vulnerable).toBe(false);

    until(()=>fight.vulnerable);
    boss.body.applyImpulse.mockClear();
    returnBanana();
    ram(0); // A brush cannot steal the returned banana’s credit.
    expect(fight.lastHit).toBe("banana");
    boss.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({won:true,bananaKO:true});
    hero.pos.y = -5;
    tick(90);
    expect(fight.terminal).toEqual({won:true,bananaKO:true});
  });

  it("aims the first visible frame and ends boost on a mid-rush stun", () => {
    const { fight, boss, until, ram } = arena(2);
    until(()=>fight.volley);
    expect(fight.volley.vz).toBeCloseTo(1);
    expect(fight.volley.reach).toBeCloseTo(22);
    until(()=>fight.move === "rush");
    boss.ramBoostActiveUntilMs = 99999;
    ram();
    expect(fight.stunUntil).toBeGreaterThan(fight.time);
    expect(boss.ramBoostActiveUntilMs).toBe(0);
  });

  it("drives, throws and charges from the first phase", () => {
    const { fight, until } = arena();
    let throttle = 0;
    until(()=>{ throttle = Math.max(throttle, fight.axis.forward); return fight.volley; });
    until(()=>{ throttle = Math.max(throttle, fight.axis.forward); return fight.shots.length === 1; });
    until(()=>fight.axis.boostHeld);
    expect(fight.move).toBe("wind");
    until(()=>fight.move === "rush");
    expect(fight.axis).toMatchObject({ boostHeld:false, forward:1 });
    until(()=>fight.move === "winded");
    expect(fight.isOpen()).toBe(true);
    expect(throttle).toBe(1);
  });

  it("aims ahead of a moving player and fans the throw in phase two", () => {
    const straight = arena(1), led = arena(2);
    for (const { hero, fight, until } of [straight, led]) {
      hero.vel.x = 12;
      until(()=>fight.shots.length);
    }
    expect(straight.fight.shots).toHaveLength(1);
    expect(led.fight.shots).toHaveLength(3);
    const bearing = fight => Math.atan2(fight.shots[Math.floor(fight.shots.length/2)].vx, 1);
    expect(bearing(straight.fight)).toBeCloseTo(0, 2);
    expect(bearing(led.fight)).toBeGreaterThan(.1);
  });

  it("penalizes contact at low speed once per throw and permits a side dodge", () => {
    const { fight, hero, until, tick } = arena(2);
    until(()=>fight.shots.length);
    hero.pos.x += 14;
    const [first] = fight.shots;
    until(()=>!fight.shots.includes(first));
    expect(hero.body.applyImpulse).not.toHaveBeenCalled();
    hero.pos.x -= 14;
    fight.peels.length = 0;
    until(()=>fight.cues.includes("splat"));
    tick(15);
    expect(fight.cues.filter(cue=>cue === "splat")).toHaveLength(1);
    expect(fight.plates).toBe(2);
  });

  it("cancels a wind-up on a solid hit", () => {
    const { fight, until, ram } = arena(1);
    until(()=>fight.volley);
    ram();
    expect(fight.volley).toBeNull();
    expect(fight.shots).toHaveLength(0);
    expect(fight.strikes).toBe(3);
  });

  it("closes the opening, straightens the tie and only then hints", () => {
    const { fight, until, returnBanana } = arena(1);
    expect(fight.hintLevel()).toBe(0);
    returnBanana();
    expect(fight.isOpen()).toBe(true);
    until(()=>!fight.isOpen());
    expect(fight.phase).toBe(1);
    expect(fight.missedOpening).toBe(true);
    expect(fight.cues).toContain("recover");
    // One missed chance is not a reason to spell it out.
    expect(fight.hintLevel()).toBe(0);
    fight.misses += 2;
    expect(fight.hintLevel()).toBe(1);
  });

  it("needs a run-up to break a crate and shows when it held", () => {
    const { fight, tick, ram } = arena(2);
    tick(10);
    ram(-3);
    expect(fight.lastPlateHitAt).toBe(-1);
    ram(-10);
    expect(fight.plates).toBe(2);
    expect(fight.lastPlateHitAt).toBeGreaterThan(0);
  });

  it("repairs one crate per fight and stops when hit", () => {
    const { fight, boss, tick, until, ram } = arena(2);
    tick(10);
    ram();
    expect(fight.plates).toBe(1);
    until(()=>fight.move === "repair");
    until(()=>fight.repair > 0);
    until(()=>fight.plates === 2);
    ram();
    expect(fight.plates).toBe(1);
    for (let i=0;i<900;i++) { tick(); expect(fight.move).not.toBe("repair"); }

    const second = arena(2);
    second.tick(10);
    second.ram();
    second.until(()=>second.fight.repair > 0);
    second.ram();
    expect(second.fight.phase).toBe(3);
    expect(second.fight.repair).toBe(0);
    expect(boss.body.applyImpulse).toHaveBeenCalled();
  });

  it("caps the speed a ram can add to either cart", () => {
    const { fight, hero, boss, tick } = arena(1);
    tick();
    hero.pendingRam = { impulse:{ x:0, y:0, z:180 }, moment:40 };
    fight.ram(0);
    expect(hero.pendingRam.impulse.z / 2).toBeLessThan(12);
    expect(hero.pendingRam.moment).toBeLessThan(40);
    boss.pendingRam = { impulse:{ x:3, y:0, z:0 }, moment:0 };
    fight.ram(1);
    expect(boss.pendingRam.impulse.x).toBe(3);
  });

  it("leaves a missed banana on the floor, where it trips a charging Gary", () => {
    const { fight, hero, boss, until, tick } = arena(1);
    until(()=>fight.shots.length);
    hero.pos.x += 8;
    until(()=>fight.peels.length);
    expect(fight.peels[0].z).toBeGreaterThan(12);
    hero.pos.x -= 8;
    fight.peels.length = 0;
    until(()=>fight.move === "rush");
    fight.peels.push({ x:boss.pos.x, z:boss.pos.z, at:fight.time-1 });
    boss.vel.z = 20;
    tick();
    expect(fight.stunSource).toBe("peel");
    expect(fight.isOpen()).toBe(true);
    expect(fight.peels).toHaveLength(0);
  });

  it("skids a player who drives over a peel, but not one who creeps past", () => {
    const { fight, hero, tick } = arena(1);
    tick();
    fight.peels.push({ x:hero.pos.x, z:hero.pos.z, at:fight.time-1 });
    hero.vel.x = 3;
    tick();
    expect(fight.peels).toHaveLength(1);
    hero.vel.x = 14;
    tick();
    expect(fight.peels).toHaveLength(0);
    expect(fight.spin.until).toBeGreaterThan(fight.time+.5);
  });

  it("gloats after landing a hit and pays for it", () => {
    const { fight, until, ram } = arena(1);
    until(()=>fight.move === "rush");
    fight.ram(0);
    expect(fight.move).toBe("gloat");
    expect(fight.isOpen()).toBe(true);
    ram(-12);
    expect(fight.strikes).toBe(2);
  });

  it("spins the player out on a banana, holds the slide and follows it with a charge", () => {
    const { fight, hero, until, tick } = arena(1);
    hero.body.angvel = () => ({ x:0, y:4, z:0 });
    hero.body.setAngvel = vi.fn();
    until(()=>fight.cues.includes("splat"));
    expect(fight.spin.until).toBeGreaterThan(fight.time);
    hero.pos.y = .38;
    tick();
    expect(hero.body.setAngvel).toHaveBeenCalledWith({ x:0, y:0, z:0 }, true);
    expect(fight.volley).toBeNull();
    until(()=>fight.move === "wind" || fight.volley);
    expect(fight.move).toBe("wind");
    // He starts winding up during the spin but cannot arrive before it ends.
    expect(fight.moveUntil).toBeGreaterThan(fight.spin.until);
    until(()=>fight.time > fight.spin.until);
    hero.body.setAngvel.mockClear();
    tick();
    expect(hero.body.setAngvel).not.toHaveBeenCalled();
  });

  it.each(["easy","medium","hard"])("always leaves time to recover before the follow-up charge on %s", difficulty => {
    for (const phase of [1,2,3]) {
      const { fight, until } = arena(phase, difficulty);
      until(()=>fight.spin.until > 0);
      const { until:over } = fight.spin;
      until(()=>fight.move === "rush" || fight.time > over);
      expect(fight.time).toBeGreaterThan(over);
    }
  });

  it("drops what he is holding when he is rammed mid-throw", () => {
    const { fight, hero, until, ram } = arena(2);
    until(()=>fight.volley);
    hero.pos.z = -5;
    ram();
    expect(fight.peels).toHaveLength(2);
  });

  it("litters behind him while he is being chased", () => {
    const { fight, hero, boss, until } = arena(2);
    boss.vel.z = 12;
    until(()=>{ hero.pos.z = -3; if (fight.move === "chase") fight.ram(0); return fight.cues.includes("litter"); });
    expect(fight.peels.length).toBeGreaterThan(0);
  });

  it("answers a returned banana with a charge", () => {
    const { fight, until, returnBanana } = arena(2);
    returnBanana();
    until(()=>fight.volley || fight.move === "wind");
    expect(fight.move).toBe("wind");
  });

  it("does not throw through the central filing cabinets", () => {
    const { fight, hero, boss, tick } = arena();
    hero.pos.x = boss.pos.x = 0;
    for (let i=0;i<600;i++) {
      tick();
      expect(fight.shots).toHaveLength(0);
    }
    expect(fight.phase).toBe(1);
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
    const { fight, hero, boss, until, tick, ram } = arena(3);
    until(()=>fight.vents.length);
    expect(fight.vents[0].at-fight.time).toBeGreaterThan(1);
    // A checkpoint retry must not repeat the promotion speech.
    expect(fight.line.text).not.toContain("SIX MONTHS");
    ram();
    expect(fight.lastHit).toBe("");
    hero.body.applyImpulse.mockClear();
    fight.shots.length = 0;
    until(()=>fight.vents.some(v=>v.burst));
    tick(4);
    expect(hero.body.applyImpulse.mock.calls.length).toBeLessThanOrEqual(1);
    ram();
    boss.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({won:true,bananaKO:false});
  });

  it("dazes Gary when he is caught in his own vent", () => {
    const { fight, boss, hero, until } = arena(3);
    until(()=>fight.vents.length);
    const { x, z } = fight.vents[0];
    hero.pos.z = z + 20;
    boss.pos.x = x;
    boss.pos.z = z;
    until(()=>fight.stunSource === "vent");
    expect(fight.isOpen()).toBe(true);
  });

  it("requires the player to survive and guards missing slots", () => {
    const { fight, hero, boss, tick, until } = arena(3);
    fight.ram(1);
    fight.step([],1/60,-2,vi.fn());
    expect(fight.time).toBe(0);
    until(()=>fight.vulnerable);
    fight.ram(1);
    hero.pos.y = boss.pos.y = -3;
    tick();
    expect(fight.terminal).toEqual({won:false,bananaKO:false});
  });

  it("caps both clash rebounds on victim 0 and clears player rebound before a phase-1 shrug launch on victim 1", () => {
    // victim === 0 while Gary is armored in Phase 1: cap both hero.pendingRam and boss.pendingRam.
    const bossWin = arena(1, "medium");
    bossWin.hero.vel.z = -16;
    bossWin.boss.vel.z = 16;
    bossWin.tick();
    bossWin.hero.pendingRam = { impulse: { x: 0, y: 0, z: 40 }, moment: 10 };
    bossWin.boss.pendingRam = { impulse: { x: 0, y: 0, z: -40 }, moment: 10 };
    bossWin.fight.ram(0);
    expect(Math.hypot(bossWin.hero.pendingRam.impulse.x, bossWin.hero.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(5.1);
    expect(Math.hypot(bossWin.boss.pendingRam.impulse.x, bossWin.boss.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(5.01);

    // victim === 1 while Gary is armored in Phase 1: clear hero.pendingRam before shrug launch().
    const shrugCase = arena(1, "medium");
    shrugCase.hero.vel.z = -20;
    shrugCase.tick();
    shrugCase.hero.pendingRam = { impulse: { x: 0, y: 0, z: 40 }, moment: 10 };
    shrugCase.boss.pendingRam = { impulse: { x: 0, y: 0, z: -40 }, moment: 10 };
    shrugCase.hero.body.applyImpulse.mockClear();
    shrugCase.fight.ram(1);
    expect(shrugCase.hero.pendingRam).toBeNull();
    expect(shrugCase.hero.body.applyImpulse).toHaveBeenCalledOnce();
    expect(Math.hypot(shrugCase.boss.pendingRam.impulse.x, shrugCase.boss.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(5.01);

    // victim === 1 in Phase 2 (no shrug launch): cap hero's counter pendingRam by safe player slam cap.
    const p2Case = arena(2, "medium");
    p2Case.hero.vel.z = -20;
    p2Case.tick();
    p2Case.hero.pendingRam = { impulse: { x: 0, y: 0, z: 40 }, moment: 10 };
    p2Case.boss.pendingRam = { impulse: { x: 0, y: 0, z: -40 }, moment: 10 };
    p2Case.fight.ram(1);
    expect(Math.hypot(p2Case.hero.pendingRam.impulse.x, p2Case.hero.pendingRam.impulse.z) / 2).toBeLessThanOrEqual(6.51);
  });
});
