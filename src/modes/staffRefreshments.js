// staffRefreshments.js — CH1-W4B Match 5 ("Staff Refreshments") fixed-step host logic.
// Cup-only variation of Storerooms Blue Light Special:
//   - Zone-linked breakable banana crates around each new zone rim (clamped clear of pits).
//   - Bursting a crate drops 1 active banana peel (grace window protects the breaker).
//   - Any of the 4 carts (player + Karen/Kevin/Wayne) hitting a peel spins out with
//     always-on pit-edge safety braking so peels cost zone position rather than cheap pit KOs.
// Zero Three.js dependencies; steps strictly on fixed 60 Hz simulation dt.

export const REFRESHMENTS_MAX_CRATES = 3;
export const REFRESHMENTS_MAX_PEELS = 5;
export const REFRESHMENTS_PEEL_LIFE = 14; // seconds (sim-time)
const REFRESHMENTS_PEEL_RADIUS = 1.35; // meters
const REFRESHMENTS_CRATE_RADIUS = 1.65; // meters
const CRATE_BREAK_SPEED = 2.5;
const PEEL_SLIP_SPEED = 3.5;
const PEEL_BREAKER_GRACE = 0.45; // seconds before newly-dropped peel arms
const RE_SPIN_IMMUNITY = 1.4; // seconds after spin ends before same slot can spin again

// Storerooms geometry constants (matches backroomsSupermarket / garyFight)
const SHAFT = 20;
const PIT_CLEAR = 8.0; // min Chebyshev distance from each (±20, ±20) pit center
const FURNITURE_CLEAR = 5.4; // min distance from (0, 0) center furniture pile
const RIM_LIMIT = 33.0; // stay well inside 38 m Storerooms rim

const DIFFICULTY_TUNING = {
  easy: { spinSec: 0.65, slick: 1.9 },
  medium: { spinSec: 0.75, slick: 1.5 },
  hard: { spinSec: 0.80, slick: 1.25 },
};

function shaftGap(x, z) {
  return Math.max(Math.abs(Math.abs(x) - SHAFT), Math.abs(Math.abs(z) - SHAFT));
}

function isSafeSpawn(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) > RIM_LIMIT) return false;
  if (Math.hypot(x, z) < FURNITURE_CLEAR) return false;
  if (shaftGap(x, z) < PIT_CLEAR) return false;
  return true;
}

function nearPitOrRim(x, z) {
  return shaftGap(x, z) < 7.2 || Math.max(Math.abs(x), Math.abs(z)) > 34.5;
}

function bodyMass(body) {
  const m = typeof body?.mass === "function" ? body.mass() : NaN;
  return Number.isFinite(m) && m > 0 ? m : 1;
}

function makeSpinSlot() {
  return { from: 0, until: 0, side: 1, slideX: 0, slideZ: 0, readyAt: 0 };
}

/**
 * Deterministic candidate crate spots around a Blue Light zone rim, guaranteed pit-safe.
 * @param {number} zx
 * @param {number} zz
 * @param {number} zoneIndex
 * @param {number} desiredCount
 */
export function pickShipmentCrates(zx, zz, zoneIndex, desiredCount) {
  const out = [];
  const baseAngle = zoneIndex * 1.37 + 0.4;
  const step = (Math.PI * 2) / 12;
  for (let i = 0; i < 12 && out.length < desiredCount; i += 1) {
    // Spread angles around the zone so crates don't clump together.
    const idx = (i * 5) % 12;
    const angle = baseAngle + idx * step;
    const radius = 6.2 + (i % 2) * 1.4;
    const x = zx + Math.cos(angle) * radius;
    const z = zz + Math.sin(angle) * radius;
    if (!isSafeSpawn(x, z)) continue;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < 3.2)) continue;
    out.push({
      id: zoneIndex * 10 + out.length,
      x,
      z,
      yaw: angle + Math.PI / 2,
      whole: true,
    });
  }
  return out;
}

/**
 * @param {string} [difficulty]
 */
export function createStaffRefreshments(difficulty = "medium") {
  const level = DIFFICULTY_TUNING[difficulty] ?? DIFFICULTY_TUNING.medium;
  const spins = [makeSpinSlot(), makeSpinSlot(), makeSpinSlot(), makeSpinSlot()];
  /** @type {Array<{ id: number, x: number, z: number, yaw: number, whole: boolean }>} */
  const crates = [];
  /** @type {Array<{ id: number, x: number, z: number, at: number, graceUntil: number }>} */
  const peels = [];
  /** @type {Array<{ type: string, x?: number, z?: number, vx?: number, vz?: number, yaw?: number, slot?: number }>} */
  const events = [];
  let peelSeq = 0;

  const state = {
    time: 0,
    zoneIndex: -1,
    closingShift: false,
    zoneX: 0,
    zoneZ: 0,
    crates,
    peels,
    spins,
    events,
    syncZone,
    step,
    clear,
  };

  function emit(ev) {
    if (events.length < 24) events.push(ev);
  }

  /**
   * Synchronize crate shipments whenever Blue Light opens a new zone.
   * @param {{ index: number, zoneX: number, zoneZ: number, closingShift?: boolean } | null} view
   */
  function syncZone(view) {
    if (!view || !Number.isInteger(view.index)) return;
    state.zoneX = view.zoneX;
    state.zoneZ = view.zoneZ;
    const wasClosing = state.closingShift;
    state.closingShift = Boolean(view.closingShift);
    if (state.closingShift && !wasClosing) {
      emit({ type: "closingShift", x: view.zoneX, z: view.zoneZ });
    }
    if (view.index === state.zoneIndex) return;
    state.zoneIndex = view.index;
    const count = state.closingShift ? REFRESHMENTS_MAX_CRATES : 2;
    const fresh = pickShipmentCrates(view.zoneX, view.zoneZ, view.index, count);
    crates.length = 0;
    for (const c of fresh) crates.push(c);
    emit({ type: "shipment", x: view.zoneX, z: view.zoneZ });
  }

  function dropPeel(x, z) {
    if (!isSafeSpawn(x, z)) return;
    while (peels.length >= REFRESHMENTS_MAX_PEELS) peels.shift();
    peels.push({
      id: ++peelSeq,
      x,
      z,
      at: state.time,
      graceUntil: state.time + PEEL_BREAKER_GRACE,
    });
  }

  function triggerSpin(slotIndex, cart, p, lv) {
    const s = spins[slotIndex];
    if (!s || state.time < s.readyAt) return false;
    s.from = state.time;
    s.until = state.time + level.spinSec;
    s.side = ((slotIndex + peelSeq) % 2 === 0) ? 1 : -1;
    s.slideX = lv.x;
    s.slideZ = lv.z;
    s.readyAt = s.until + RE_SPIN_IMMUNITY;
    cart.ramBoostActiveUntilMs = 0;
    emit({ type: "slip", slot: slotIndex, x: p.x, z: p.z });
    return true;
  }

  function applySkid(slotIndex, cart, p, dt) {
    const s = spins[slotIndex];
    if (!s || state.time >= s.until) return;
    // A ram impulse or leaving the floor cleanly ends the spin-out.
    if (cart.pendingRam || p.y > 1.6 || p.y < -0.2) {
      s.until = state.time;
      return;
    }
    const body = cart.body;
    const v = body.linvel();
    const mass = bodyMass(body);
    // Always brake hard near a Storerooms shaft or outer rim so peels cost zone
    // tempo rather than causing cheap unavoidable pit self-KOs.
    const projectedX = p.x + s.slideX * 0.3;
    const projectedZ = p.z + s.slideZ * 0.3;
    const damping = nearPitOrRim(projectedX, projectedZ) || nearPitOrRim(p.x, p.z) ? 9.5 : level.slick;
    const keep = Math.exp(-damping * dt);
    s.slideX *= keep;
    s.slideZ *= keep;
    body.applyImpulse({ x: (s.slideX - v.x) * mass * 0.6, y: 0, z: (s.slideZ - v.z) * mass * 0.6 }, true);
    const av = body.angvel?.();
    if (av) body.setAngvel({ x: av.x, y: 0, z: av.z }, true);
  }

  /**
   * Fixed 60 Hz physics step.
   * @param {Array<any>} carts
   * @param {number} dt Fixed timestep in seconds.
   */
  function step(carts, dt) {
    if (!Number.isFinite(dt) || dt <= 0 || !Array.isArray(carts)) return;
    state.time += dt;

    // Expire old peels on simulation time (pause-safe).
    for (let i = peels.length - 1; i >= 0; i -= 1) {
      if (state.time - peels[i].at >= REFRESHMENTS_PEEL_LIFE) {
        peels.splice(i, 1);
      }
    }

    const n = Math.min(4, carts.length);
    for (let slot = 0; slot < n; slot += 1) {
      const cart = carts[slot];
      if (!cart?.body || cart.respawnAtMs != null || cart.isShattering || cart.isSuddenDeathSpectator) continue;
      const p = cart.body.translation();
      if (!p || p.y < -1.5 || p.y > 1.8) {
        if (state.time < spins[slot].until) spins[slot].until = state.time;
        continue;
      }
      const lv = cart.body.linvel();
      const speed = Math.hypot(lv.x, lv.z);

      // 1. Breakable banana crates -> burst + drop 1 peel with breaker grace window.
      if (speed >= CRATE_BREAK_SPEED) {
        for (let i = 0; i < crates.length; i += 1) {
          const crate = crates[i];
          if (!crate.whole) continue;
          if (Math.hypot(p.x - crate.x, p.z - crate.z) <= REFRESHMENTS_CRATE_RADIUS) {
            crate.whole = false;
            emit({ type: "crateBurst", slot, x: crate.x, z: crate.z, vx: lv.x, vz: lv.z, yaw: crate.yaw });
            dropPeel(crate.x, crate.z);
          }
        }
      }

      // 2. Armed banana peels -> spin out any cart (player or rival).
      if (speed >= PEEL_SLIP_SPEED && state.time >= spins[slot].readyAt) {
        for (let i = peels.length - 1; i >= 0; i -= 1) {
          const peel = peels[i];
          if (state.time < peel.graceUntil) continue;
          if (Math.hypot(p.x - peel.x, p.z - peel.z) <= REFRESHMENTS_PEEL_RADIUS) {
            if (triggerSpin(slot, cart, p, lv)) {
              peels.splice(i, 1);
              break;
            }
          }
        }
      }

      // 3. Step active skid physics.
      applySkid(slot, cart, p, dt);
    }
  }

  function clear() {
    state.time = 0;
    state.zoneIndex = -1;
    state.closingShift = false;
    crates.length = 0;
    peels.length = 0;
    events.length = 0;
    for (let i = 0; i < spins.length; i += 1) {
      spins[i] = makeSpinSlot();
    }
  }

  return state;
}
