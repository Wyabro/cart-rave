import { setTrial, previewHit } from "./ram-preview.mjs";
import { RAPIER } from "../../src/physics/rapierInstance.js";
import { getLastHitBy } from "../../src/stores/gameStore.js";
import { clearActiveCartContactsForCart } from "../../src/simulation.js";
import { pose, state } from "./tape.mjs";

const radius = p => Math.hypot(p[0], p[2]);
const length = v => Math.hypot(v.x, v.z);
const dot = (a, b) => (a.x * b.x + a.z * b.z) / (length(a) * length(b) || 1);

// Capture after contact resolution, before the queued shove. Never modify the
// verifying world. Run the branches only after all original pose/hash checks.
export function createRamStudy(t, run, prepareFrame, config) {
  const pending = [], samples = [];
  return {
    credit(slot, position, initial) {
      if (getLastHitBy().get(slot)?.attackerSlotIndex === t.local) pending.push({slot, initial});
    },
    capture(index, world, carts, local) {
      for (const {slot, initial} of pending.splice(0)) {
        const target = carts.find(c => c.slotIndex === slot);
        const a = local.body.translation(), p = target.body.translation();
        const line = { x: p.x - a.x, z: p.z - a.z };
        const v = local._preStepLinvel;
        // Scoring uses the approach. The glancing shove separately checks exit velocity.
        const impulse = target.pendingRam?.impulse;
        const info = {
          step: index + 1, slot, initial, radius: length(p),
          boost: local.ramBoostActiveUntilMs > t.frames[index].now ? local.boostChargeMultiplier : 0,
          speed: length(v), alignment: dot(v, line), outward: dot(v, p),
          exitAlignment: dot(local.body.linvel(), line), contactOutward: dot(line, p),
          shove: impulse ? length(impulse) / target.body.mass() : 0,
          shoveOutward: impulse ? dot(impulse, p) : null
        };
        const contacts = Array.from(globalThis.replayContacts, ([key, pair]) =>
          [key, { ...pair, a: pair.a.slotIndex, b: pair.b.slotIndex }]);
        samples.push({ info, line, contacts, snapshot: world.takeSnapshot(), states: carts.map(c => state(c)) });
      }
    },
    compare() {
      return samples.map(sample => {
        const { info } = sample;
        const control = branch(sample, "stock");
        const result = { ...info, control };
        if (control.steps < 30) return result;
        if (globalThis.replayRequest.ramTrials) {
          if (control.firstDifference) throw Error("Control diverged at " + control.firstDifference);
          for (const mode of ["minimum", "recovery", "both"])
            result[mode] = branch(sample, mode, control.steps);
          return result;
        }
        for (const mode of ["coast", "delay", "steer", "throttle", "short", "soft", "ease", "redirect", "tap", "glance"]) {
          if (mode === "glance" && !(info.boost > 0 && info.boost <= .31 && !info.shove && info.alignment > 0)) continue;
          if (mode === "tap" && !(info.boost > 0 && info.boost <= .31 && info.shove)) continue;
          if (mode === "redirect" && !info.shove) continue;
          result[mode] = branch(sample, mode, control.steps);
        }
        return result;
      });
    }
  };

  function branch({ info, snapshot, states, line, contacts }, mode, limit = 120) {
    const world = RAPIER.World.restoreSnapshot(snapshot);
    const eventQueue = new RAPIER.EventQueue(true);
    const carts = t.roster.map(([slot, b, c], i) => ({
      ...structuredClone(states[i]), slotIndex: slot,
      body: world.getRigidBody(b), collider: world.getCollider(c)
    }));
    const bySlot = new Map(carts.map(c => [c.slotIndex, c]));
    const target = bySlot.get(info.slot);
    const localCart = bySlot.get(t.local);
    const npcs = t.npcs.map(slot => bySlot.get(slot));
    const row = { steps: 0, peak: info.radius, steering: 0, throttle: 0 };
    try {
      if (globalThis.replayRequest.ramTrials && mode !== "stock") {
        setTrial(mode);
        previewHit(localCart, target, t.frames[info.step - 1].now, info.initial);
      }
      // Test a modest contact-normal shove only for taps lacking a queued impulse.
      if (mode === "glance") {
        const scale = 5 * target.body.mass() / length(line);
        target.pendingRam = {
          impulse: { x: line.x * scale, y: 0, z: line.z * scale },
          remainingSteps: 1, totalSteps: 1, moment: 0
        };
      }
      globalThis.replayContacts.clear();
      for (const [key, pair] of contacts) {
        globalThis.replayContacts.set(key, { ...pair, a: bySlot.get(pair.a), b: bySlot.get(pair.b) });
      }
      const ram = target.pendingRam;
      if (mode === "redirect" || mode === "tap") {
        const v = ram.impulse;
        const mag = length(v);
        if (mode === "redirect") {
          // Rotate 25% toward the center-to-center contact line at fixed magnitude.
          const x = .75 * v.x + .25 * mag * line.x / length(line);
          const z = .75 * v.z + .25 * mag * line.z / length(line);
          const scale = mag / Math.hypot(x, z);
          v.x = x * scale;
          v.z = z * scale;
        } else {
          v.x *= 1.15;
          v.z *= 1.15;
        }
        ram.moment = line.x * v.z - line.z * v.x;
      }
      for (let j = 0; j < limit; j++) {
        const f = t.frames[info.step + j];
        if (!f || f.ops.some(([slot, op, , kind]) => !kind && slot === info.slot && op === "setRotation")) break;
        const onSpill = prepareFrame(f, world, carts, bySlot, config);
        const axes = new Map(f.ai.map(([slot, axis, patch]) => [slot, { axis, patch }]));
        run({
          world, eventQueue, allCarts: carts, localCart, npcs, isHost: true,
          now: f.now, dt: t.dt,
          callbacks: {
            onSpill,
            getAxis: () => ({ ...f.axis }),
            getAiAxis(now, c) {
              const input = axes.get(c.slotIndex);
              if (!input) return { forward: 0, turn: 0 };
              Object.assign(c, input.patch);
              const axis = { ...input.axis };
              if (c === target) {
                row.steering += Math.abs(axis.turn || 0);
                row.throttle += Math.abs(axis.forward || 0);
                if (mode === "ease" && j < 12) axis.forward *= j / 12;
                if (mode === "soft" && j < 12) {
                  axis.turn *= .5;
                  axis.forward *= .5;
                }
                if (mode === "short" && j < 6) axis.forward = axis.turn = 0;
                if (mode === "throttle" && j < 12) axis.forward = 0;
                if (mode === "steer" && j < 12) axis.turn = 0;
                if (mode === "coast" || (mode === "delay" && j < 12)) axis.forward = axis.turn = 0;
              }
              return axis;
            }
          }
        });
        const p = pose(target);
        const recorded = f.poses[carts.indexOf(target)];
        if (mode === "stock" && p.some((n, k) => n !== recorded[k])) {
          row.firstDifference = info.step + j + 1;
          break;
        }
        row.steps++;
        row.min = Math.min(row.min ?? info.radius, radius(p));
        row.peak = Math.max(row.peak, radius(p));
        row.radius = radius(p);
        row.height = p[1];
        if (j === 29) row.half = { radius: row.radius, peak: row.peak, height: row.height };
        if (p[1] < -10) {
          row.fall = info.step + j + 1;
          break;
        }
        if (j === 2) row.speed = Math.hypot(p[7], p[9]);
      }
      return row;
    } finally {
      setTrial(undefined);
      carts.forEach(clearActiveCartContactsForCart);
      eventQueue.free();
      world.free();
    }
  }
}
