import { describe, expect, it } from "vitest";
import { clearPath, coached, createCoachDriver, createCoachScript, lines } from "../../src/ui/training/coach.js";
import { beginLesson } from "../../src/ui/training/lessons.js";

const view = (over = {}) => ({ player: { boostChargeMultiplier: 0, ramBoostActiveUntilMs: 0 },
  distance: 20, bumped: false, outcome: null, ...over });

describe("Kevin's lines", () => {
  it("coaches every lesson and leaves free practice alone", () => {
    expect([0, 1, 2, 3, 4, 5, 6].filter(coached)).toEqual([0, 1, 2, 3, 4, 5]);
    const script = createCoachScript();
    script.begin(6, 0);
    script.update(beginLesson(6), view(), 100);
    expect(script.line).toBe("");
  });

  it("answers each boost result once, then goes quiet", () => {
    const script = createCoachScript(), state = beginLesson(1);
    const player = { boostChargeMultiplier: 0, ramBoostActiveUntilMs: 0 };
    script.begin(1, 0);
    expect(script.line).toBe(lines.boost);
    state.tooQuick = true;
    script.update(state, view({ player }), 100);
    expect(script.line).toBe(lines.tooQuick);
    state.tooQuick = false;
    Object.assign(player, { boostChargeMultiplier: .7, ramBoostActiveUntilMs: 1000 });
    script.update(state, view({ player }), 200);
    expect(script.line).toBe(lines.tooMuch);
    script.update(state, view({ player }), 1100);
    Object.assign(player, { boostChargeMultiplier: .3, ramBoostActiveUntilMs: 2000 });
    state.short = true;
    script.update(state, view({ player }), 1200);
    expect(script.line).toBe(lines.short);
    script.update(state, view({ player }), 2100);
    Object.assign(player, { boostChargeMultiplier: .7, ramBoostActiveUntilMs: 4000 });
    script.update(state, view({ player }), 2200);
    expect(script.line).toBe(lines.early);
    script.update(state, view({ player }), 9000);
    expect(script.line).toBe("");
  });

  it("notices missed gates, missed bars and an empty ring", () => {
    const script = createCoachScript();
    script.begin(0, 0);
    script.update(beginLesson(0), view({ missed: true }), 100);
    expect(script.line).toBe(lines.missedGate);
    const hop = beginLesson(2);
    script.begin(2, 0);
    script.update(hop, view(), 100);
    expect(script.line).toBe(lines.hop);
    hop.bar = 27;
    script.update(hop, view(), 200);
    expect(script.line).toBe(lines.missedBar);
    const ring = beginLesson(5);
    script.begin(5, 0);
    ring.elapsed = 400;
    script.update(ring, view(), 100);
    expect(script.line).toBe(lines.leftRing);
    script.update(ring, view({ outcome: "passed" }), 200);
    expect(script.line).toBe(lines.finale);
  });

  it("gets cut off by the hit and comes back in new paint", () => {
    const script = createCoachScript(), ram = beginLesson(3);
    script.begin(3, 0);
    script.update(ram, view({ distance: 9 }), 1000);
    ram.hit = true;
    script.update(ram, view({ distance: 3, bumped: true }), 5000);
    expect(script.line).toBe(lines.ramClose);
    script.update(ram, view({ outcome: "passed" }), 5100);
    expect(script.line).toBe(lines.ramPassed);
    script.begin(4, 7000, { ramPassed: true });
    expect(script.line).toBe(lines.returned);
    script.update(beginLesson(4), view(), 11000);
    expect(script.line).toBe(lines.paint);
    script.begin(4, 0);
    expect(script.line).toBe(lines.cargo);
  });
});

function cart(x, z) {
  const at = { x, y: .4, z }, v = { x: 0, y: 0, z: 0 };
  let q = { x: 0, y: 0, z: 0, w: 1 };
  return { at, lastRamTimeMs: 0, body: {
    translation: () => ({ ...at }), linvel: () => ({ ...v }), rotation: () => q,
    setLinvel: next => Object.assign(v, next), setRotation: next => { q = next; }, setAngvel() {}, applyImpulse() {},
    move(dt) { at.x += v.x * dt; at.z += v.z * dt; },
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
        const move = driver.update(player, now, dt);
        if (move) moves.push([move, kevin.at.z]);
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

  it("hops just before the bar", () => {
    const { moves, run } = lesson(2);
    run(5);
    expect(moves).toHaveLength(1);
    expect(moves[0][0]).toBe("Hop");
    expect(moves[0][1]).toBeGreaterThan(3);
    expect(moves[0][1]).toBeLessThan(7);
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
