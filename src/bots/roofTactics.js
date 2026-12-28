import { FAN_PERIOD_MS, FAN_BLAST_START_MS, FAN_PULL_RADIUS, FAN_PULL_START_MS } from "../physics/nightShiftFan.js";
import { _stepRoundNowMs } from "../physics/stepState.js";
import { gameStore } from "../stores/gameStore.js";
import { isOnSpawnBooth } from "../physics/arenaHazards.js";
import { botTargetPosition } from "./targets.js";

/** @typedef {{x:number, z:number, y?:number, tactic:string, aiDriveIntent:"patrol"|"chase", targetSlot?:number}} RoofGoal */

// Step out of a closing ram lane on the side we are already slipping toward.
// Both possible exits run tangentially away from suction, never through it.
/** @returns {RoofGoal | null} */
function evade(cart, p, carts, fan, radius) {
  if (radius < fan.halfWidth || radius > FAN_PULL_RADIUS + 5) return null;
  const nx = (p.x - fan.x) / radius, nz = (p.z - fan.z) / radius;
  const own = cart.body?.linvel?.();
  if (!own) return null;
  for (const other of carts ?? []) {
    if (other === cart) continue;
    const q = botTargetPosition(other);
    if (!q || Math.abs(q.y - p.y) > 1) continue;
    const dx = q.x - p.x, dz = q.z - p.z;
    const behind = dx*nx + dz*nz;
    if (behind < 2 || behind > 13) continue;
    const v = other.body.linvel?.();
    if (!v || v.x*nx + v.z*nz > -8) continue;
    const vx = v.x - own.x, vz = v.z - own.z;
    const closing = -(vx*nx + vz*nz);
    if (closing < 8 || behind > .68*closing) continue;
    const side = (dz + vz*behind/closing)*nx - (dx + vx*behind/closing)*nz;
    if (Math.abs(side) > 2.2) continue;
    const step = side > 0 ? -7 : 7;
    return { x: p.x + 3*nx - step*nz, z: p.z + 3*nz + step*nx,
      tactic: "fanDodge", aiDriveIntent: "patrol" };
  }
  return null;
}

/** Classic only. Pick a position for the existing driver, never push a cart directly.
 * @returns {RoofGoal | null}
 */
export function roofTactic(hazards, cart, p, carts, human, difficulty) {
  const fan = hazards?.acLaunchers?.[0];
  if (fan?.kind !== "fan" || difficulty === "easy" || !Number.isFinite(_stepRoundNowMs)) return null;
  const start = gameStore.getState().roundStartedAtMs;
  if (!(start > 0) || _stepRoundNowMs < start) return null;
  const t = (_stepRoundNowMs - start) % FAN_PERIOD_MS;
  const floor = hazards.sampleFloorY;
  if (!floor || p.y - floor(p.x, p.z) > 1.25) return null;
  const radius = Math.hypot(p.x - fan.x, p.z - fan.z);
  if (t >= FAN_PULL_START_MS - 600) {
    const escape = evade(cart, p, carts, fan, radius);
    if (escape) return escape;
  }
  if (!human || difficulty !== "hard") return null;
  const targetSlot = human.humanSlot;
  const victim = carts?.[targetSlot];
  const q = botTargetPosition(victim);
  if (!q || q.y - floor(q.x, q.z) > 1.25) return null;
  const gap = Math.hypot(p.x - q.x, p.z - q.z);
  if (gap < 1.6 || gap > 25) return null;
  const v = victim.body.linvel?.();
  const lead = Math.min(.32, (gap - 1.6) / 21);
  const x = q.x + (v?.x ?? 0)*lead, z = q.z + (v?.z ?? 0)*lead;
  const r = Math.hypot(x - fan.x, z - fan.z);
  // Commit from the outside. Aim slightly outside the predicted centre on
  // a glancing approach so the collision normal points back at the fan.
  if (t >= FAN_PULL_START_MS - 1400 && t < FAN_BLAST_START_MS
    && r >= fan.halfWidth - 1 && r <= FAN_PULL_RADIUS + 6 && (radius > FAN_PULL_RADIUS || cart.aiTarget?.tactic === "fanRam")) {
    const nx = (x - fan.x)/r, nz = (z - fan.z)/r;
    const behind = (p.x - x)*nx + (p.z - z)*nz;
    const across = (p.z - z)*nx - (p.x - x)*nz;
    const until = (FAN_BLAST_START_MS - t) / 1000;
    if (behind > 1 && Math.abs(across) < 1 + behind*.34 && gap / 27 < until + .15) {
      // Allow roughly 0.45 s for a ten-metre run-up, then another
      // quarter of a second for the victim to coast over the grille.
      const commit = gap / 23 + .04 + Math.max(.12, (r - 5.5) / 29);
      if (until <= commit || gap < 5) {
        return { x: x + nx*.65, z: z + nz*.65, tactic: "fanRam", aiDriveIntent: "chase", targetSlot };
      }
      if (gap <= 13 && until < commit + 1.5 && Math.hypot(v?.x ?? 0, v?.z ?? 0) < 5) {
        return { x, z, tactic: "fanWait", aiDriveIntent: "patrol", targetSlot };
      }
    }
    // Leave a run-up on the flat deck. Don't circle a victim on a missed cycle.
    const runway = Math.max(14, r + 6);
    const sx = fan.x + nx*runway, sz = fan.z + nz*runway;
    const distance = Math.hypot(sx-p.x, sz-p.z);
    if (behind > -2 && distance > 2 && distance/15 + .65 < until && floor(sx, sz) < 1) {
      return { x: sx, z: sz, tactic: "fanSetup", aiDriveIntent: "patrol", targetSlot };
    }
  }

  // Attack across a side crest, along the deck. An outward dash over the
  // front crest has too little room to land before the roof edge.
  if (floor(x, z) >= 2.8 && floor(p.x, p.z) < 2.8 && Math.abs(z) < 10
    && Math.abs(p.z) > 10 && Math.abs(p.x - x) < 6 && Math.abs(x) < hazards.arenaHalf - 5) {
    return { x, z, y: floor(x, z), targetSlot, tactic: "bankRam", aiDriveIntent: "chase" };
  }
  return null;
}

// Give a nearby rival a real chase, not a single steering tick. Keep this
// commitment on the goal so a collision, respawn or lost target ends it.
export function roofDuel(cart, p, carts, slots, humanSlot, now, map, planned) {
  const current = cart.aiTarget;
  const locked = current?.tactic === "roofDuel" && now < current.untilMs;
  let pressure = 0;
  let nearest = Infinity, targetSlot = -1, target;
  for (let i = 0; i < (carts?.length ?? 0); i++) {
    const other = carts[i];
    if (other === cart || slots?.[i]?.kind !== "npc") continue;
    const q = botTargetPosition(other);
    if (!q || isOnSpawnBooth(q) || map.outerFloorLeft(q.x, q.z) < 0
      || q.y - map.floorY(q.x, q.z, q.y) > 1.25) continue;
    if (other.aiTarget?.targetSlot === humanSlot) pressure++;
    const gap = Math.hypot(q.x - p.x, q.z - p.z);
    if (locked && current.targetSlot !== i) continue;
    if (gap < nearest) {
      nearest = gap;
      targetSlot = i;
      target = q;
    }
  }
  if (!target) return null;
  if (!locked) {
    // A second attacker can still take a good fan shot. Redirect a third,
    // or take a closer rival when someone else already has the player.
    const afterHit = cart.aiRunUpUntilMs > 0 && now < cart.aiRunUpUntilMs + 900;
    const human = botTargetPosition(carts[humanSlot]);
    const distance = human ? Math.hypot(human.x - p.x, human.z - p.z) : 0;
    const easyPick = (pressure > 0 || afterHit) && nearest < distance * .65;
    if (pressure < 2 && (planned || !easyPick)) return null;
  }
  const v = carts[targetSlot].body.linvel();
  const lead = Math.min(.28, nearest / 30);
  return { x: target.x + v.x * lead, z: target.z + v.z * lead, y: target.y, targetSlot, aiDriveIntent: /** @type {const} */ ("chase"),
    tactic: "roofDuel", untilMs: locked ? current.untilMs : now + 1600 };
}
