import { describe, expect, it } from "vitest";
import { clearPath, coached, createCoachDriver, createCoachScript, lines } from "../../src/ui/training/coach.js";
import { beginLesson } from "../../src/ui/training/lessons.js";

describe("Kevin's lines", () => {
  it("appears in every lesson and leaves free practice alone", () => {
    expect([0, 1, 2, 3, 4, 5, 6].filter(coached)).toEqual([0, 1, 2, 3, 4, 5]);
    const script = createCoachScript();
    script.begin(6, 0);
    expect(script.line).toBe("");
  });

  it("speaks once as a lesson starts, then stays quiet through retries", () => {
    const script = createCoachScript();
    script.begin(1, 0);
    expect(script.line).toBe(lines.boost);
    script.update(1, false, 4000);
    expect(script.line).toBe("");
    script.begin(1, 5000);
    expect(script.line).toBe("");
    script.update(1, true, 6000);
    expect(script.line).toBe("");
  });

  it("answers the ram, comes back for Cargo and closes on Blue Light", () => {
    const script = createCoachScript();
    script.begin(3, 0);
    script.update(3, true, 1000);
    expect(script.line).toBe(lines.ramPassed);
    script.begin(4, 3000, { ramPassed: true });
    expect(script.line).toBe(lines.returned);
    script.begin(5, 9000);
    expect(script.line).toBe("");
    script.update(5, true, 12000);
    expect(script.line).toBe(lines.finale);
    script.update(5, true, 15000);
    expect(script.line).toBe("");
  });

  it("has nothing to take back in Cargo when Ram was skipped", () => {
    const script = createCoachScript();
    script.begin(4, 0);
    expect(script.line).toBe("");
  });
});

function cart(x, z) {
  const at = { x, y: .4, z }, v = { x: 0, y: 0, z: 0 };
  let q = { x: 0, y: 0, z: 0, w: 1 };
  const linvels = [];
  return { at, linvels, lastRamTimeMs: 0, body: {
    translation: () => ({ ...at }), linvel: () => ({ ...v }), rotation: () => q,
    setLinvel: next => { linvels.push({ ...next }); Object.assign(v, next); },
    setRotation: next => { q = next; }, setAngvel() {},
    applyImpulse(imp) { v.x += imp.x ?? 0; v.y += imp.y ?? 0; v.z += imp.z ?? 0; },
    move(dt) { at.x += v.x * dt; at.z += v.z * dt; v.y = 0; },
  } };
}

describe("Kevin's driving", () => {
  const dt = 1 / 60;
  function lesson(index) {
    const state = beginLesson(index), kevin = cart(0, 0), player = cart(state.x, state.z);
    const driver = createCoachDriver(kevin);
    const mark = driver.begin(state, 0);
    Object.assign(kevin.at, { x: mark.x, z: mark.z });
    let now = 0, fired = 0;
    const moves = [];
    const run = seconds => {
      for (let i = 0; i < seconds * 60; i++) {
        now += dt * 1000;
        const before = kevin.linvels.length;
        const move = driver.update(player, now, dt);
        if (move) moves.push([move, kevin.at.z, kevin.linvels.slice(before)]);
        if (move) fired++;
        kevin.body.move(dt);
        player.body.move(dt);
      }
      return fired;
    };
    return { kevin, player, mark, moves, run, now: () => now };
  }

  it("boosts once in his own lane and stops on deck", () => {
    const { kevin, mark, run } = lesson(1);
    expect(run(5)).toBe(1);
    expect(kevin.at.z).toBeCloseTo(mark.z - 13, 0);
    expect(kevin.at.x).toBeCloseTo(mark.x, 1);
    expect(kevin.isChargingBoost).toBe(false);
  });

  it("waits for the player, then leads through every gate and clears the lane", () => {
    const { kevin, player, mark, run } = lesson(0);
    run(2);
    expect(kevin.at.z).toBe(mark.z);
    player.body.setLinvel({ x: 0, y: 0, z: -16 });
    for (let i = 0; i < 20; i++) {
      run(.1);
      if (kevin.at.z > -4) expect(kevin.at.x).toBeCloseTo(14, 1);
      if (kevin.at.z > -4) expect(kevin.at.z).toBeLessThan(player.at.z - 2);
    }
    player.body.setLinvel({ x: 0, y: 0, z: 0 });
    run(2);
    expect(kevin.at.x).toBeGreaterThan(18);
  });

  it("hops just before each of the three bars", () => {
    const { moves, run } = lesson(2);
    run(6);
    expect(moves.map(([move]) => move)).toEqual(["Hop", "Hop", "Hop"]);
    beginLesson(2).bars.forEach((bar, i) => {
      const gap = moves[i][1] - (26 - bar);
      expect(gap).toBeGreaterThan(2);
      expect(gap).toBeLessThan(4);
      const tickLinvels = moves[i][2];
      expect(tickLinvels.length).toBeGreaterThan(0);
      expect(tickLinvels.at(-1).y).toBeGreaterThan(0);
    });
  });

  it("moves up the lane when the player leaves him behind", () => {
    const { kevin, player, run } = lesson(1);
    run(4);
    const before = kevin.at.z;
    player.at.z = -6;
    player.body.setLinvel({ x: 0, y: 0, z: -4 });
    run(2);
    expect(kevin.at.z).toBeLessThan(before - 5);
    expect(Math.hypot(kevin.at.x, kevin.at.z)).toBeLessThan(25);
  });

  it("never drives in the ram lesson and lets a shove roll out", () => {
    const ram = lesson(3);
    expect(ram.run(4)).toBe(0);
    expect(ram.kevin.at).toMatchObject({ x: ram.mark.x, z: ram.mark.z });
    const boost = lesson(1);
    boost.run(1.6);
    boost.kevin.lastRamTimeMs = boost.now();
    boost.kevin.body.setLinvel({ x: 9, y: 0, z: 0 });
    boost.run(.5);
    expect(boost.kevin.body.linvel().x).toBe(9);
  });

  it("keeps paths off the sundial", () => {
    expect(clearPath({ x: -19, z: 10 }, { x: -19, z: -10 })).toBe(true);
    expect(clearPath({ x: -19, z: 0 }, { x: 19, z: 0 })).toBe(false);
  });
});
