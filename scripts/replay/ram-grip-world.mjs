import { getRoundState } from "../../src/stores/gameStore.js";
import { CONFIG } from "../../src/config.js";
import { RAPIER } from "../../src/physics/rapierInstance.js";
import { runFixedPhysicsStep, clearActiveCartContactsForCart, getAiAxis } from "../../src/simulation.js";
import { sampleSlickrockCapSurface } from "../../src/levels/slickrockDivide.js";
import { decode } from "./tape.mjs";

function edge(level, z) {
  if (level === "classicRecord") return Math.sqrt(26.4 ** 2 - z ** 2);
  if (level === "slickrockDivide") {
    let x = 36;
    while (x > 0 && sampleSlickrockCapSurface(x, z).fraction > 1) x -= .01;
    return x;
  }
  return { backrooms: 38, rooftop: 36, lastCheckout: 27, zanzibar: 31.7 }[level];
}

export async function compare(level, floorTest = false) {
  const t = JSON.parse(await (await fetch("/probe.ccr")).text(), decode);
  if (t.level !== level || t.rules !== "classic" || t.version !== RAPIER.version()) throw Error("Wrong snapshot");
  const clock = getRoundState().startedAtMs + 3000;
  const snapshot = Uint8Array.from(t.snapshot);
  const rows = [];
  const variants = floorTest ? [1, "fixed"] : [1, .9, .8, .65, "local"];
  const random = Math.random;
  try {
    const lanes = level === "rooftop" ? [8, 11] : level === "lastCheckout" ? [10, -10] : [7, -7];
    for (const lane of lanes)
      for (const gap of [4, 8, 10, 12, 14, 16])
        for (const swap of [false, true])
          for (const recovery of ["coast", "inward", "bot"]) {
            if (swap && recovery === "bot") continue;
            for (const type of gap === 12 ? ["equal", "side", "slow", "charged"] : ["charged"]) {
              for (const grip of variants) run(lane, gap, swap, recovery, type, grip);
            }
          }
    return rows;
  } finally {
    Math.random = random;
  }

  function run(lane, gap, swap, recovery, type, grip) {
    let seed = 42;
    Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32;
    const factor = floorTest ? 1 : grip === "local" ? (level === "classicRecord" ? .65 : 1) : grip;
    const world = RAPIER.World.restoreSnapshot(snapshot);
    if (floorTest && level === "classicRecord") {
      const floor = world.castRay(new RAPIER.Ray({ x: 13, y: 2, z: lane }, { x: 0, y: -1, z: 0 }), 3, true).collider.parent();
      if (!floor.isKinematic()) throw Error("Use the original Cart Rave snapshot");
      if (grip === "fixed") floor.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    }
    const eventQueue = new RAPIER.EventQueue(true);
    const carts = t.roster.map(([slot, b, c]) => ({
      ...structuredClone(t.frames[0].delta[slot]),
      probeWorld: world, body: world.getRigidBody(b), collider: world.getCollider(c)
    }));
    for (const c of carts.splice(2)) c.body.setEnabled(false);
    const [human, npc] = carts;
    const [a, d] = swap ? [npc, human] : carts;
    const side = type === "side";
    const x = edge(level, lane) - gap;
    function place(c, px, sign, speed) {
      const y = level === "slickrockDivide" ? sampleSlickrockCapSurface(px, lane).y : 0;
      c.body.setTranslation({ x: px, y: y + .375, z: lane }, true);
      c.body.setRotation({ x: 0, y: sign * Math.SQRT1_2, z: 0, w: sign ? Math.SQRT1_2 : 1 }, true);
      c.body.setLinvel({ x: speed, y: 0, z: 0 }, true);
      c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    place(a, x - (side ? 2.05 : 2.55), -1, 16);
    place(d, x, side ? 0 : 1, side ? 0 : type === "slow" ? -2 : -16);
    if (type === "charged") Object.assign(a, { isChargingBoost: true, boostChargeStartedAtMs: 500 });
    const start = d.body.translation();
    const r = { level, lane, gap, swap, recovery, type, grip, lift: 0, out: false, attackerOut: false };
    const slots = [{ kind: "human", connId: "0" }, { kind: "npc", connId: "1" }];
    const axis = (c, i) => ({
      forward: i >= 5 && c === d && recovery === "inward" ? 1 : 0,
      turn: 0, boostHeld: c === a && type === "charged" && i === 0
    });
    for (let i = 0; i < 240; i++) {
      // Only the receiving cart, for 18 steps after a staged fully charged direct hit.
      d.probeGrip = r.charged && i >= r.hit && i < r.hit + 18 ? factor : 1;
      runFixedPhysicsStep({
        world, eventQueue, allCarts: carts, localCart: human, npcs: [npc], isHost: true,
        now: 2000 + i * t.dt * 1000, roundNowMs: clock + i * t.dt * 1000, dt: t.dt,
        callbacks: {
          getAxis: () => axis(human, i),
          getAiAxis: (now, c) => i >= 5 && recovery === "bot" ? getAiAxis(now, c, carts, slots) : axis(c, i)
        }
      });
      if (!r.hit && d.pendingRam) {
        r.impact = d.body.linvel().x;
        r.hit = i + 1;
        r.charged = a.ramBoostActiveUntilMs > 2000 && a.boostChargeMultiplier === 1;
      }
      const p = d.body.translation();
      if (i === 2) r.launch = d.body.linvel().x;
      if (i === 29) {
        r.dx = p.x - start.x;
        r.dz = p.z - start.z;
      }
      if (i < 30) r.lift = Math.max(r.lift, p.y - start.y);
      if (p.y < CONFIG.fall.yThreshold) r.out = true;
      if (a.body.translation().y < CONFIG.fall.yThreshold) r.attackerOut = true;
    }
    if (r.hit !== 2 || r.charged !== (type === "charged") ||
        a.body.mass() !== d.body.mass() || a.cargoFullness01 !== d.cargoFullness01 ||
        !Number.isFinite(r.dx)) throw Error(JSON.stringify(r));
    rows.push(r);
    carts.forEach(clearActiveCartContactsForCart);
    eventQueue.free();
    world.free();
  }
}
