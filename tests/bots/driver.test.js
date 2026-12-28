import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decode } from "../../scripts/replay/tape.mjs";
import { yawFromQuaternion } from "../../src/physics/cartHeading.js";
import { _scratchAngvel, _scratchLinvel, _scratchPos, _scratchRot, setStepRoundNowMs } from "../../src/physics/stepState.js";
import { getEdgeVictimBias, setLevelHazards } from "../../src/simulation.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { checkoutLaneVelocity, resolveCheckoutRoundSeconds } from "../../src/levels/lastCheckout.js";
import { sampleSlickrockCapSurface } from "../../src/levels/slickrockDivide.js";
import { gameStore } from "../../src/stores/gameStore.js";
import { advanceMotion, createMotion, followFloor } from "../../src/bots/cartPrediction.js";
import { getAiAxis } from "../../src/bots/brain.js";
import { getArenaMap } from "../../src/bots/arenaMap.js";
import { npcBoostPathIsUnsafe, npcHopIsUnsafe } from "../../src/bots/boost.js";
import { getActiveAiDifficulty, setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { canIdle, drive } from "../../src/bots/driver.js";

const FLOOR_Y = 0.375;
const STOREROOMS = {
  squareHoles: [{ x: 20, z: 20 }, { x: -20, z: 20 }, { x: 20, z: -20 }, { x: -20, z: -20 }],
  half: 4.25, arenaHalf: 38, avoidMargin: 3, suctionBand: 2.6,
  circularKeepOuts: [{ x: 0, z: 0, radius: 3.4, margin: 1.7, solid: true, wall: true }],
};

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  setLevelHazards(STOREROOMS, "backrooms");
});
afterEach(() => {
  vi.restoreAllMocks();
  setStepRoundNowMs(undefined);
  setLevelHazards(null);
});

function setScratch(m) {
  Object.assign(_scratchPos, { x: m.x, y: m.floor + Math.max(m.y, FLOOR_Y), z: m.z });
  Object.assign(_scratchRot, { x: 0, y: Math.sin(m.yaw / 2), z: 0, w: Math.cos(m.yaw / 2) });
  Object.assign(_scratchLinvel, { x: m.vx, y: m.vy, z: m.vz });
  Object.assign(_scratchAngvel, { x: 0, y: m.spin, z: 0 });
}

/** Drives a predicted cart toward a goal and reports the trip. */
function trip(start, goal, { seconds = 8, carts = [], isPrey = () => true } = {}) {
  const map = getArenaMap();
  const m = Object.assign(createMotion(), start);
  const cart = { slotIndex: 1, aiTarget: { ...goal, aiDriveIntent: "chase" }, aiSteerGain: 1.2, aiReverseUntilMs: 0, aiDriveIntent: "chase" };
  let least = Infinity;
  for (let t = 0; t < seconds; t += 0.05) {
    setScratch(m);
    const move = drive(map, 1000 + t * 1000, cart, carts, isPrey, false);
    advanceMotion(m, move.forward, move.turn, true, map.floorVelocity?.(m.x, m.z, 0));
    if (map.banked) followFloor(m, map.floorY(m.x, m.z, m.floor + m.y));
    least = Math.min(least, map.floorLeft(m.x, m.z), map.solidLeft(m.x, m.z, m.floor + m.y));
    if (Math.hypot(goal.x - m.x, goal.z - m.z) < 2 && !(goal.y > 1 && m.floor < 1)) return { seconds: t, least, m, cart };
  }
  return { seconds: Infinity, least, m, cart };
}

describe("cart prediction", () => {
  it("matches how recorded bots moved", () => {
    const tape = JSON.parse(gunzipSync(readFileSync("tests/replays/bots-storerooms.ccr")), decode);
    const errors = [];
    const carts = tape.roster.map(() => ({}));
    const boosting = tape.frames.map((f) => {
      f.delta.forEach((change, i) => Object.assign(carts[i], change));
      return carts.map((c) => f.now <= (c.ramBoostActiveUntilMs ?? 0));
    });
    const controls = (at, slot) => tape.frames[at].ai.find(([s]) => s === slot)?.[1] ?? { forward: 0, turn: 0 };
    for (let n = 10; n < tape.frames.length - 20; n += 5) {
      for (const slot of tape.npcs) {
        const from = tape.frames[n].poses[slot];
        if (from[1] > 0.6 || Math.abs(from[8]) > 1) continue;
        // One step of the model covers three physics steps. Skip it when the pedal changed in between.
        const pedal = (at) => Math.sign(controls(at, slot).forward);
        if (![0, 3, 6, 9, 12, 15].every((k) => pedal(n + k + 1) === pedal(n + k + 2) && pedal(n + k + 1) === pedal(n + k + 3))) continue;
        const m = Object.assign(createMotion(), {
          x: from[0], z: from[2], vx: from[7], vz: from[9], spin: from[11], y: from[1], vy: from[8],
          yaw: yawFromQuaternion({ x: from[3], y: from[4], z: from[5], w: from[6] }),
        });
        for (let k = 0; k < 6; k += 1) {
          const at = n + 1 + k * 3;
          const axis = controls(at, slot);
          m.boost = boosting[at][slot] ? 1 : 0;
          advanceMotion(m, axis.forward, axis.turn, true);
        }
        const to = tape.frames[n + 18].poses[slot];
        errors.push(Math.hypot(m.x - to[0], m.z - to[2]));
      }
    }
    errors.sort((a, b) => a - b);
    expect(errors.length).toBeGreaterThan(100);
    // 0.3 s covers about 6 m. Rams and landings are in here too, so only the middle is tight.
    expect(errors[Math.floor(errors.length * 0.5)]).toBeLessThan(0.5);
    expect(errors[Math.floor(errors.length * 0.8)]).toBeLessThan(1.6);
  });

  it("gives a thrown cart no grip until it lands", () => {
    const m = Object.assign(createMotion(), { y: FLOOR_Y, vy: 12, vz: 10 });
    for (let t = 0; t < 0.35; t += 0.05) advanceMotion(m, -1, 1, false);
    expect(m.vz).toBe(10);
    for (let t = 0; t < 1; t += 0.05) advanceMotion(m, -1, 0, false);
    expect(m.y).toBeLessThan(0.5);
    expect(m.vz).toBeGreaterThan(5);
  });

  it("restores grip on a landing frame (y <= REST_Y, vy <= -GRIP_VY) without inventing grip below the floor", () => {
    // Landing on the floor with sharp downward velocity still steers and brakes immediately.
    const landed = Object.assign(createMotion(), { y: 0.36, vy: -6, vz: -12 });
    advanceMotion(landed, -1, 1, false);
    expect(landed.vy).toBe(0);
    expect(landed.yaw).toBeGreaterThan(0);
    expect(-landed.vz).toBeLessThan(12);

    // followFloor zeroes downward velocity when clamping a falling cart onto a higher deck.
    const clamped = Object.assign(createMotion(), { floor: 0, y: 1.2, vy: -5 });
    followFloor(clamped, 1.0);
    expect(clamped.y).toBe(0.5);
    expect(clamped.vy).toBe(0);

    // A cart already falling past the rim below y=0 stays airborne with no phantom floor grip.
    const falling = Object.assign(createMotion(), { y: -2.5, vy: -10, vz: -12 });
    advanceMotion(falling, -1, 1, false);
    expect(falling.vy).toBe(-10);
    expect(falling.yaw).toBe(0);
    expect(falling.vz).toBe(-12);
  });
});

describe("driver", () => {
  it("goes after players near any drop, the outer edge included", () => {
    for (const [x, z] of [[36.5, 0], [0, -37], [26.8, 20]]) expect(getEdgeVictimBias(x, z)).toBeGreaterThan(0.5);
    for (const [x, z] of [[10, 0], [30, 5], [20, 9]]) expect(getEdgeVictimBias(x, z)).toBe(0);
  });

  it("goes straight to a goal in the open", () => {
    const { seconds, m } = trip({ x: -10, z: 9 }, { x: 10, z: 10 });
    expect(seconds).toBeLessThan(2.5);
    expect(Math.hypot(m.vx, m.vz)).toBeGreaterThan(15);
  });

  it("keeps its speed up in an open turn, and slows down for a corner", () => {
    const slowest = (start, goal) => {
      let least = Infinity;
      const m = Object.assign(createMotion(), start);
      const cart = { slotIndex: 1, aiTarget: { ...goal, aiDriveIntent: "chase" }, aiSteerGain: 1.2, aiReverseUntilMs: 0 };
      for (let t = 0; t < 1; t += 0.05) {
        setScratch(m);
        const move = drive(getArenaMap(), 1000 + t * 1000, cart, [], () => true, false);
        advanceMotion(m, move.forward, move.turn, true);
        least = Math.min(least, Math.hypot(m.vx, m.vz));
      }
      return least;
    };
    expect(slowest({ x: 10, z: 30, vz: -21 }, { x: -25, z: 34 })).toBeGreaterThan(12);
    // Now with the center pile in the way.
    expect(slowest({ x: 8, z: 0, vz: -21 }, { x: -12, z: 0 })).toBeLessThan(8);
  });

  it("gets around holes and furniture without touching them", () => {
    const spots = [[30, 0], [-30, 4], [8, 32], [-6, -31], [33, 33], [-33, -33], [12, 0], [0, -11]];
    for (const [x, z] of spots) {
      for (const [gx, gz] of spots) {
        if (x === gx && z === gz) continue;
        const { seconds, least } = trip({ x, z, yaw: 1 }, { x: gx, z: gz });
        expect(seconds, `${x},${z} to ${gx},${gz}`).toBeLessThan(6);
        expect(least, `${x},${z} to ${gx},${gz}`).toBeGreaterThan(0.75);
      }
    }
  });

  it("stops short of the edge when the goal is beside it", () => {
    const { seconds, least } = trip({ x: 20, z: 0, vx: 22, yaw: -Math.PI / 2 }, { x: 35, z: 0 });
    expect(seconds).toBeLessThan(1);
    expect(least).toBeGreaterThan(0.9);
  });

  it("rams a player who camps beside the edge", () => {
    const player = { slotIndex: 0, body: { translation: () => ({ x: 36.3, y: FLOOR_Y, z: 0 }), linvel: () => ({ x: 0, y: 0, z: 0 }) } };
    const { seconds, m } = trip({ x: 18, z: 4, yaw: -Math.PI / 2 }, { x: 36.3, z: 0 }, { carts: [player] });
    expect(seconds).toBeLessThan(2);
    expect(Math.hypot(m.vx, m.vz)).toBeGreaterThan(12);
  });

  it("saves itself when shoved toward an edge", () => {
    const { least } = trip({ x: 27, z: 0, vx: 20, yaw: 0 }, { x: 0, z: 10 });
    expect(least).toBeGreaterThan(0.5);
  });

  it("climbs back from the lip", () => {
    const { seconds } = trip({ x: 39, z: 5, yaw: 0 }, { x: 25, z: 5 });
    expect(seconds).toBeLessThan(3);
  });

  it("drives out of a hole's pull", () => {
    const { least, seconds } = trip({ x: 20, z: 13.9, yaw: 0 }, { x: 10, z: 0 });
    expect(seconds).toBeLessThan(3);
    expect(least).toBeGreaterThan(1.2);
  });

  it("gets going from a standstill anywhere", () => {
    const map = getArenaMap();
    const goal = { x: -33, z: -30 };
    // Beside a corner of the route and nose first against the furniture are the spots that froze carts.
    for (const [x, z] of [[28.4, 12.4], [11.7, 12.6], [12.5, 29.3], [1.8, 4.2], [-3.8, -2.9], [4.2, 2.6]]) {
      for (let yaw = 0; yaw < 6; yaw += 1) {
        const m = Object.assign(createMotion(), { x, z, yaw });
        const cart = { slotIndex: 1, aiTarget: { ...goal }, aiSteerGain: 1.2, aiReverseUntilMs: 0 };
        let gone = 0;
        for (let t = 0; t < 2; t += 0.05) {
          setScratch(m);
          const move = drive(map, 1000 + t * 1000, cart, [], () => false, false);
          // The prediction has no walls. Real ones hold the cart where it is.
          const from = { x: m.x, z: m.z };
          advanceMotion(m, move.forward, move.turn, true);
          if (map.solidLeft(m.x, m.z) < 1) Object.assign(m, from, { vx: 0, vz: 0 });
          gone = Math.max(gone, Math.hypot(m.x - x, m.z - z));
        }
        expect(gone, `from ${x},${z} facing ${yaw}`).toBeGreaterThan(3);
      }
    }
  });

  it("hits its prey and steers clear of other carts", () => {
    const other = { slotIndex: 2, body: { translation: () => ({ x: 0, y: FLOOR_Y, z: 10 }), linvel: () => ({ x: 0, y: 0, z: 0 }) } };
    const miss = (isPrey) => {
      const map = getArenaMap();
      const m = Object.assign(createMotion(), { x: -14, z: 10, yaw: -Math.PI / 2, vx: 15 });
      const cart = { slotIndex: 1, aiTarget: { x: 14, z: 10 }, aiSteerGain: 1.2, aiReverseUntilMs: 0 };
      let gap = Infinity;
      for (let t = 0; t < 1.6; t += 0.05) {
        setScratch(m);
        const move = drive(map, 1000 + t * 1000, cart, [other], isPrey, false);
        advanceMotion(m, move.forward, move.turn, false);
        gap = Math.min(gap, Math.hypot(m.x, m.z - 10));
      }
      return gap;
    };
    expect(miss(() => true)).toBeLessThan(1);
    expect(miss(() => false)).toBeGreaterThan(1.6);
  });

  it("rams the rival it has a feud with", () => {
    const other = { slotIndex: 2, body: { translation: () => ({ x: 0, y: FLOOR_Y, z: 10 }), linvel: () => ({ x: 0, y: 0, z: 0 }) } };
    const closest = (tactic) => {
      const m = Object.assign(createMotion(), { x: -14, z: 10, yaw: -Math.PI / 2, vx: 15 });
      const cart = { slotIndex: 1, aiTarget: { x: 14, z: 10, tactic }, aiNextDecisionMs: 1e9, aiReverseUntilMs: 0, aiPauseUntilMs: 0 };
      let gap = Infinity;
      for (let t = 0; t < 1.6; t += 0.05) {
        setScratch(m);
        const move = getAiAxis(1000 + t * 1000, cart, [other], [null, null, { kind: "npc" }]);
        advanceMotion(m, move.forward, move.turn, false);
        gap = Math.min(gap, Math.hypot(m.x, m.z - 10));
      }
      return gap;
    };
    expect(closest("feud")).toBeLessThan(1);
    expect(closest(undefined)).toBeGreaterThan(1.6);
  });

  it("backs up when it has not moved for a while, unless a drop is behind it", () => {
    const stuck = (x, yaw) => {
      const cart = { slotIndex: 1, aiTarget: { x: 0, z: 30 }, aiSteerGain: 1.2, aiReverseUntilMs: 0, aiNextDecisionMs: 1e9 };
      for (let now = 1000; now < 4000; now += 50) {
        setScratch({ ...createMotion(), x, z: 0, yaw });
        const move = drive(getArenaMap(), now, cart, [], () => true, false);
        if (now < cart.aiReverseUntilMs) return move.forward;
      }
      return cart.aiNextDecisionMs < 1e9 ? "new goal" : "nothing";
    };
    expect(stuck(10, 0)).toBe(-1);
    // Facing in from the east edge.
    expect(stuck(36, Math.PI / 2)).toBe("new goal");
  });
});

describe("boosts and hops", () => {
  const open = (from, to, y = FLOOR_Y) => !npcBoostPathIsUnsafe({ x: from[0], y, z: from[1] }, { x: to[0], z: to[1] });

  it("needs a runway that stays on the floor, out of the holes and off the furniture", () => {
    expect(open([10, -10], [10, -5])).toBe(true);
    expect(open([25, 0], [30, 0])).toBe(false);
    expect(open([-8, 0], [-4, 0])).toBe(false);
    expect(open([10, 20], [13, 20])).toBe(false);
  });

  it("clears the Cart Rave rim and hole", () => {
    setLevelHazards(null, "classicRecord");
    expect(open([12, 0], [18, 0])).toBe(false);
    expect(open([12, 0], [6, 0])).toBe(false);
    expect(open([12, 0], [12, 6])).toBe(true);
  });

  it("clears the Sundial rim", () => {
    setLevelHazards({ isOctagon: true, arenaHalf: 31.7, circumRadius: 34.3 }, "zanzibar");
    expect(open([10, 5], [4, 5])).toBe(true);
    expect(open([24, 0], [28, 0])).toBe(false);
  });

  it("leaves landing room before boosting up a bank, and permits inward attacks", () => {
    setLevelHazards(getNightShiftBlockoutHazards(), "rooftop");
    for (const side of [-1, 1]) {
      expect(open([12 * side, 0], [21 * side, 0])).toBe(false);
      expect(open([29 * side, 0], [20 * side, 0], 3.4)).toBe(true);
      expect(open([12 * side, 24], [21 * side, 24])).toBe(true);
    }
  });

  it("does not hop toward a drop", () => {
    expect(npcHopIsUnsafe({ x: 28, z: 0 }, { x: 20, z: 0 })).toBe(true);
    expect(npcHopIsUnsafe({ x: 28, z: 0 }, { x: -20, z: 0 })).toBe(false);
  });

  it("rejects boosts whose 18.9 m runway lands inside a hole, suction band or solid plinth", () => {
    // Cart Rave: runwayEnd lands inside the center hole (0, 0).
    setLevelHazards(null, "classicRecord");
    expect(open([18.9, 0], [12, 0])).toBe(false);

    // Storerooms: runwayEnd lands inside the (20, 20) pit, its suction band, or the center furniture pile.
    setLevelHazards(STOREROOMS, "backrooms");
    expect(open([1.1, 20], [8, 20])).toBe(false);
    expect(open([-4.5, 20], [5, 20])).toBe(false);
    expect(open([18.9, 0], [12, 0])).toBe(false);
  });
});

describe("Night Shift", () => {
  const start = 50000;
  beforeEach(() => {
    setLevelHazards(getNightShiftBlockoutHazards(), "rooftop");
    gameStore.setState({ roundStartedAtMs: start });
    setStepRoundNowMs(start);
  });
  afterEach(() => gameStore.getState().resetRoundToLobby());

  it("follows the actual bank surface, regardless of starting height", () => {
    const map = getArenaMap();
    expect(map.floorY(29, 0, 4)).toBeCloseTo(3);
    expect(map.floorY(20, 0, 0.4)).toBeGreaterThan(0);
    expect(map.floorY(20, 0, 4)).toBe(map.floorY(20, 0, 0.4));
    expect(map.floorY(0, 0, 0.4)).toBe(0);
  });

  it("chases a player up the bank from all over the deck", () => {
    const upstairs = { x: 29, y: 3 + FLOOR_Y, z: 1 };
    const times = [];
    for (const [x, z] of [[23, -32], [32, -20], [10, -20], [30, 12], [23, -8], [16, 0], [5, 30], [-30, 10], [-10, -30]]) {
      const floor = getArenaMap().floorY(x, z, 0);
      for (let yaw = 0; yaw < 6; yaw += 1) times.push(trip({ x, z, yaw, floor, y: FLOOR_Y }, upstairs, { seconds: 10 }).seconds);
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.5)]).toBeLessThan(3.5);
    expect(times[Math.floor(times.length * 0.9)]).toBeLessThan(7);
  });

  it("crosses the idle grille and detours during suction, warning and blast", () => {
    const from = { x: -14, z: 1 };
    const to = { x: 14, z: 0 };
    const idle = getArenaMap();
    expect(idle.nextCorner(from, to, 1.9)).toBeNull();
    expect(npcBoostPathIsUnsafe(from, to)).toBe(false);
    for (const elapsed of [10000, 12500, 13500]) {
      setStepRoundNowMs(start + elapsed);
      const active = getArenaMap();
      expect(active.inFan(0, 0)).toBe(true);
      expect(active.inFan(5, 5)).toBe(false);
      const corner = active.nextCorner(from, to, 1.9);
      expect(Math.hypot(corner.x, corner.z)).toBeGreaterThan(10);
      expect(npcBoostPathIsUnsafe(from, to)).toBe(true);
    }
    setStepRoundNowMs(start + 14000);
    expect(getArenaMap()).toBe(idle);
  });

  it("anticipates suction on Hard, reacts on Medium and is late on Easy", () => {
    const previous = getActiveAiDifficulty();
    try {
      for (const [tier, onset] of [["easy", 10400], ["medium", 10000], ["hard", 9150]]) {
        setActiveAiDifficulty(tier);
        for (const cycle of [0, 14000]) {
          setStepRoundNowMs(start + cycle + onset - 1);
          expect(getArenaMap().fan).toBeNull();
          setStepRoundNowMs(start + cycle + onset);
          expect(getArenaMap().inFan(0, 0)).toBe(true);
          setStepRoundNowMs(start + cycle + 14000);
          expect(getArenaMap().fan).toBeNull();
        }
      }
    } finally { setActiveAiDifficulty(previous); }
  });

  it("resists the warning pull even with a tempting goal, except on a committed ram", () => {
    setStepRoundNowMs(start + 13000);
    const map = getArenaMap();
    setScratch({ ...createMotion(), x: -8, yaw: -Math.PI / 2 });
    expect(canIdle(map)).toBe(false);
    const cart = { aiTarget: { x: 0, z: 0 }, aiSteerGain: 1.2, aiReverseUntilMs: 0 };
    expect(drive(map, 2000, cart, [], () => false, false, true).forward).toBe(-1);
    expect(cart.aiPlanEscaping).toBe(true);
    cart.aiTarget.tactic = "fanRam";
    expect(drive(map, 2100, cart, [], () => false, false, true).forward).toBe(1);
    expect(cart.aiPlanEscaping).toBe(false);
  });

  it("uses opposite pedals for the same risky landing and replans after touchdown", () => {
    setStepRoundNowMs(start + 15700);
    const map = getArenaMap();
    for (const sign of [1, -1]) {
      setScratch({ ...createMotion(), x: 20, vx: 12, y: 38, yaw: sign * Math.PI / 2 });
      const cart = { aiTarget: { x: 32, z: 0 }, _acLauncherState: start, aiSteerGain: 1.2, aiReverseUntilMs: 0 };
      expect(canIdle(map)).toBe(false);
      expect(drive(map, 2000, cart, [], () => false, false).forward).toBe(sign);
      expect(cart.aiDriveIntent).toBe("recover");
      setScratch({ ...createMotion(), x: 25, floor: map.floorY(25, 0, 0), yaw: sign * Math.PI / 2 });
      drive(map, 2016, cart, [], () => false, false);
      expect(cart.aiPlanMadeAtMs).toBe(2016);
      expect(cart.aiPlanEscaping).toBe(false);
    }
  });

  it("can still cross the roof during suction and drive off a live grille", () => {
    setStepRoundNowMs(start + 10000);
    const to = { x: 14, z: 0, y: FLOOR_Y };
    for (const x of [-14, 0]) {
      const { seconds, least } = trip({ x, z: 1, yaw: -Math.PI / 2, y: FLOOR_Y }, to);
      expect(least).toBeGreaterThan(0);
      expect(seconds).toBeLessThan(3);
    }
  });

  it("brakes before overshooting a chase on the outer lip", () => {
    const position = { x: 23, z: 0, vx: 20, yaw: -Math.PI / 2, y: FLOOR_Y, floor: getArenaMap().floorY(23, 0, 0) };
    const { least, seconds } = trip(position, { x: 33, y: 3 + FLOOR_Y, z: 0 });
    expect(least).toBeGreaterThan(0);
    expect(seconds).toBeLessThan(6);
  });
});

describe("The Last Checkout", () => {
  const belt = { x: 6, z: 0 };
  beforeEach(() => setLevelHazards({
    isSquareArena: true, arenaHalf: 27, floorVelocity: (x, z) => (x > 6 && Math.abs(z) <= 6 ? belt : null),
  }, "lastCheckout"));

  it("is carried along by a belt", () => {
    const m = Object.assign(createMotion(), { x: 10 });
    for (let t = 0; t < 1; t += 0.05) advanceMotion(m, 0, 0, false, belt);
    expect(m.vx).toBeCloseTo(6, 1);
    expect(m.x).toBeGreaterThan(14.5);
  });

  it("gets off a belt that carries it toward the edge", () => {
    for (let yaw = 0; yaw < 6; yaw += 0.5) {
      const { least, seconds } = trip({ x: 23.5, z: 0, vx: 6, yaw }, { x: -10, z: 10 });
      expect(least, `facing ${yaw}`).toBeGreaterThan(0.3);
      expect(seconds, `facing ${yaw}`).toBeLessThan(5);
    }
  });

  it("slides off the side when it faces the edge, instead of fighting the belt", () => {
    for (const x of [18, 20, 22, 24, 25]) {
      for (const goal of [{ x: -10, z: 10 }, { x: 18, z: 17 }, { x: 21, z: -1 }]) {
        const { seconds } = trip({ x, z: 0, yaw: -Math.PI / 2 }, goal);
        expect(seconds, `from ${x} to ${goal.x}, ${goal.z}`).toBeLessThan(5);
      }
    }
  });

  it("plans with finite outputs when the step round clock is undefined", () => {
    const startedAtMs = 1_000_000;
    gameStore.setState({ roundStartedAtMs: startedAtMs });
    setStepRoundNowMs(undefined);
    const seen = [];
    setLevelHazards({
      isSquareArena: true,
      arenaHalf: 27,
      floorVelocity: (x, z, atMs) => {
        seen.push(atMs);
        if (x > 6 && Math.abs(z) <= 6) {
          const seconds = resolveCheckoutRoundSeconds(startedAtMs, atMs, 0);
          return { x: checkoutLaneVelocity(seconds, 1), z: 0 };
        }
        return null;
      },
    }, "lastCheckout");
    const cart = { slotIndex: 1, aiTarget: { x: -10, z: 10 }, aiSteerGain: 1.2, aiReverseUntilMs: 0 };
    setScratch(Object.assign(createMotion(), { x: 16, z: 0, vx: 6, yaw: 0 }));
    const move = drive(getArenaMap(), 1100, cart, [], () => true, false);
    expect(seen.every((v) => v === undefined)).toBe(true);
    expect(Number.isFinite(move.forward)).toBe(true);
    expect(Number.isFinite(move.turn)).toBe(true);
    expect(Number.isFinite(cart.aiPlanYaw)).toBe(true);
    gameStore.getState().resetRoundToLobby();
  });
});

describe("Sundial Station", () => {
  const SUNDIAL = {
    isOctagon: true,
    arenaHalf: 31.7,
    circularKeepOuts: [{ x: 0, z: 0, radius: 7.4, margin: 1.2, solid: true, wall: false }],
  };
  beforeEach(() => setLevelHazards(SUNDIAL, "zanzibar"));

  it("recovers when shoved toward both flat and diagonal octagon edges", () => {
    const flat = trip({ x: 24, z: 0, vx: 18, yaw: 0 }, { x: 0, z: 10 });
    expect(flat.least).toBeGreaterThan(0.2);
    const diag = trip({ x: 17, z: 17, vx: 13, vz: 13, yaw: 0 }, { x: -8, z: -8 });
    expect(diag.least).toBeGreaterThan(0.2);
  });

  it("drives across the non-wall podium while clearing corner bollards and center blade", () => {
    const map = getArenaMap();
    expect(map.solidLeft(4, 0)).toBeGreaterThan(3);
    const across = trip({ x: -14, z: 2, yaw: -Math.PI / 2 }, { x: 14, z: 2 });
    expect(across.seconds).toBeLessThan(4);
    expect(across.least).toBeGreaterThan(0.5);
    const rimCorner = trip({ x: 20, z: 15, yaw: 0 }, { x: 15, z: 20 });
    expect(rimCorner.seconds).toBeLessThan(4);
    expect(rimCorner.least).toBeGreaterThan(0.5);
  });

  it("blocks boosts off flat and diagonal octagon rims while allowing inward boosts", () => {
    expect(npcBoostPathIsUnsafe({ x: 20, y: FLOOR_Y, z: 0 }, { x: 26, z: 0 })).toBe(true);
    expect(npcBoostPathIsUnsafe({ x: 15, y: FLOOR_Y, z: 15 }, { x: 20, z: 20 })).toBe(true);
    expect(npcBoostPathIsUnsafe({ x: 20, y: FLOOR_Y, z: 5 }, { x: 10, z: 5 })).toBe(false);
  });
});

describe("Red Rock Rim", () => {
  beforeEach(() => setLevelHazards({
    isRoundArena: true, arenaHalf: 27, isOnSurface: (x, z) => sampleSlickrockCapSurface(x, z).onCap,
    sampleFloorY: (x, z) => sampleSlickrockCapSurface(x, z).y,
    sampleDriveSurface: sampleSlickrockCapSurface,
    circularKeepOuts: [{ x: 9, z: -10, radius: 0.65, margin: 2.1, wall: true }],
  }, "slickrockDivide"));

  it("does not take the raised shoulder for a spawn booth", () => {
    // The booth routine drives at the center with its foot down, and off the far side.
    const { y } = sampleSlickrockCapSurface(28, 0);
    expect(y).toBeGreaterThan(2.5);
    const cart = { slotIndex: 1, aiTarget: { x: 28, z: 8 }, aiNextDecisionMs: 1e9 };
    setScratch(Object.assign(createMotion(), { x: 28, z: 0, yaw: Math.PI, floor: y, y: 0.9 }));
    getAiAxis(1000, cart, [], []);
    expect(cart.aiTarget).toEqual({ x: 28, z: 8 });
  });

  it("drives across the mesa safely and gates boosts against the uneven rim and keep-out", () => {
    const cross = trip({ x: -16, z: 4, yaw: -Math.PI / 2 }, { x: 16, z: -4 });
    expect(cross.seconds).toBeLessThan(6);
    expect(cross.least).toBeGreaterThan(0.5);
    expect(npcBoostPathIsUnsafe({ x: 18, y: FLOOR_Y, z: 0 }, { x: 24, z: 0 })).toBe(true);
    expect(npcBoostPathIsUnsafe({ x: 14, y: FLOOR_Y, z: 0 }, { x: 4, z: 0 })).toBe(false);
    expect(npcBoostPathIsUnsafe({ x: 9, y: FLOOR_Y, z: -20 }, { x: 9, z: -14 })).toBe(true);
  });
});
