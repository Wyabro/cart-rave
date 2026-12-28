// blueLightSpecial.js — MODE-01 Blue Light Special: one movable floor zone scores the round.
//
// Rules
//   - The round is divided into `zoneCount` zones (dwellMs = roundDurationMs / zoneCount, so
//     the last zone ends on the closing horn). The host opens the first zone at GO.
//   - A cart inside the zone (planar distance <= radiusM, not falling) earns one point per
//     `accrualMs` of cumulative time in the current target. Only a zone move clears partial
//     accrual, so short visits and drive-throughs still contribute.
//   - `warnLeadMs` before a move, the next target is announced (HUD "NEXT: NE" + the ring
//     turns amber). The zone teleports at the dwell boundary.
//   - The zone is the ONLY score: ring-outs still launch, spill and feed, but their points are
//     multiplied by 0 (getRulesetKoRewardMultiplier) — ROADMAP MODE-01, "Only carts inside score".
//   - Zone points go through the same host `addScores` path as KOs and also grant life cargo,
//     so the points leader becomes the slow, kiteable boss — the mode's own brake (MODE-01 plan,
//     "grantsCargo").
//
// Authority & timing
//   - Host-authoritative scoring, exactly like the Living Store directives.
//   - The schedule runs on its OWN accumulated RUNNING time (`runningMs`), never on the round
//     clock: Solo pause shifts `roundStartedAtMs` (roundLifecycle `shiftDirectiveTimersBy`) and
//     a round-clock schedule would silently swallow a zone during a pause. Accumulation only
//     advances while the phase is RUNNING, so pause, podium and the menu all freeze it.
//   - Per-slot award stagger (`staggerDivisor`): slot i's first award needs accrualMs × (1 + i/N).
//     Two carts sharing a zone therefore cross their thresholds apart, which keeps
//     `lastScoringHitAt` — the timer-end tiebreaker — a real "who earned it last", not a
//     same-millisecond coin flip.
//   - Sudden Death stays a zone race: with KO points at 0 the KO cannot decide it, so the next
//     zone award ends the round (an SD addScore ends it synchronously — gameStore SD-SCORE-STALE-1).
//
// Friends uses a shared schedule seed and accepted host snapshots. Solo keeps local timing.

import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { CONFIG } from "../config.js";
import { gameStore, RoundPhase } from "../stores/gameStore.js";
import { buildZoneCandidates, labelFor } from "../levels/zoneCandidates.js";
import { RULESETS, normalizeRulesetId } from "../../shared/rulesets.js";

/** Longest dt a single tick may credit — a backgrounded tab must not bank minutes of accrual. */
const MAX_TICK_MS = 100;

/**
 * @typedef {object} BlueLightDeps
 * @property {() => boolean} getIsHost Host-only scoring, same contract as directiveEngine.
 * @property {(entries: Array<[number, number]>) => void} addScores Batched host score commit.
 * @property {(entries: Array<[number, number]>) => void} [grantCargo] Life-cargo grant per award.
 * @property {() => Array<any> | null | undefined} getAllCarts
 * @property {() => string} getRulesetId Active match ruleset id.
 * @property {() => string | null} [getSoloRoute] Local route test, outside Cups.
 * @property {() => "staffRefreshments" | null} [getMatchVariant] Cup-only Match 5 variation.
 * @property {() => ReadonlyArray<readonly number[]> | null} [getPatrol] Fixed targets for one Cup match.
 * @property {() => number} [getZoneSeed] Nonzero for a shared objective round.
 * @property {() => { spawnRingRadius: number, spawnAngleOffset: number, innerRadius: number,
 *   deckRadius: number, hazards: any } | null} getArenaZoneParams Current level geometry.
 * @property {() => void} [onInvalidLayout] Explain a Classic fallback before the round plays.
 * @property {(x: number, z: number) => number | null} [getFloorY] Level drive-surface height
 *   (Simulation.sampleLevelFloorY) — the ring is drawn at this height on sloped arenas.
 */

/**
 * @typedef {object} BlueLightCfg
 * @property {boolean} [enabled]
 * @property {number} [zoneCount]
 * @property {number} [warnLeadMs]
 * @property {number} [accrualMs]
 * @property {number} [staggerMs]
 * @property {number} radiusM
 * @property {number} [pointsPerAward]
 * @property {boolean} [grantsCargo]
 * @property {number} [candidateRingFraction]
 * @property {number} [clearFromHoleM]
 * @property {number} [clearFromEdgeM]
 */

/** @type {BlueLightDeps | null} */
let deps = null;

/** True while a RUNNING round owns the state below (cleared on podium / lobby / countdown). */
let _roundActive = false;
/** True when this round is a Blue Light round AND has at least one legal zone. */
let _active = false;
/** Accumulated RUNNING time this round, ms. The schedule's only clock. */
let _runningMs = 0;
/** performance.now() of the previous tick. */
let _lastTickMs = 0;
/** @type {Array<{ x: number, z: number, label: string }>} */
let _schedule = [];
/** Per-zone dwell durations (ms) when a variant uses a non-uniform schedule. */
let _dwells = [];
/** Active Cup-only match variant, or null for standard Blue Light Special. */
let _variant = null;
let _seed = 0;
let _latchedRuleset = RULESETS.classic.id;
/** Scalar snapshot of the arena inputs used to build `_schedule` (zero per-frame allocs). */
const _latchedArena = {
  present: false,
  spawnRingRadius: NaN,
  spawnAngleOffset: NaN,
  innerRadius: NaN,
  deckRadius: NaN,
  hasHazards: false,
  arenaHalf: NaN,
  acLaunchers: /** @type {any} */ (null),
  squareHoles: /** @type {any} */ (null),
  squareHalf: NaN,
  circularKeepOuts: /** @type {any} */ (null),
  boxKeepOuts: /** @type {any} */ (null),
  isOnSurface: /** @type {any} */ (null),
  hasDrivablePodium: false,
  sampleFloorY: /** @type {any} */ (null),
};
let _zoneIndex = -1;
let _zoneOpenedMs = 0;
let _warnIndex = -1;
/** Local human slot used by the personal HUD progress fields. */
let _localSlotIndex = 0;
/** @type {{ x: number, z: number, label: string } | null} */
let _zone = null;
/** Floor height under the active zone centre (0 on a flat deck). */
let _zoneY = 0;
/** Per-slot time spent inside the current zone stay (ms). */
const _msInside = [0, 0, 0, 0];
/** Per-slot threshold (ms inside) at which the next point is awarded. */
const _nextAtMs = [0, 0, 0, 0];
/** Per-slot occupancy bits for this frame. */
const _occupants = [false, false, false, false];

/** Scratch HUD view — mutated in place, never re-allocated per frame. */
const _view = {
  ruleset: "blueLightSpecial",
  variant: /** @type {"staffRefreshments" | null} */ (null),
  closingShift: false,
  zoneLabel: "",
  zoneX: 0,
  zoneY: 0,
  zoneZ: 0,
  index: 0,
  count: 0,
  remainingMs: 0,
  dwellMs: 0,
  warnRemainingMs: null,
  nextLabel: null,
  nextX: 0,
  nextY: 0,
  nextZ: 0,
  occupantsMask: 0,
  personalInside: false,
  personalProgress01: 0,
  personalRemainingMs: 0,
};

/** @param {BlueLightDeps} d */
export function initBlueLight(d) {
  deps = d;
  // * Phase-exit safety net that does not depend on the rAF tick (same reason as
  // * initDirectiveEngine): leaving RUNNING must clear the HUD view even if the loop freezes.
  gameStore.subscribe((state) => {
    if (state.roundPhase !== RoundPhase.RUNNING) {
      // * The round is over (or never started): next RUNNING frame starts a fresh one.
      _roundActive = false;
      _active = false;
      _view.count = 0;
    }
  });
}

function cfg() {
  return CONFIG.modes?.blueLightSpecial;
}

/** @param {BlueLightCfg} c @param {number} [index] @returns {number} */
function dwellMsFor(c, index = _zoneIndex) {
  if (_dwells.length > 0 && index >= 0 && index < _dwells.length) {
    return _dwells[index];
  }
  const roundDurationMs = CONFIG.round?.durationMs ?? ROUND_DURATION_MS;
  const count = Math.max(1, c.zoneCount ?? 3);
  return roundDurationMs / (_schedule.length || count);
}

const STAFF_REFRESHMENTS_DWELL_FRACTIONS = [40 / 150, 40 / 150, 40 / 150, 15 / 150, 15 / 150];
const STAFF_REFRESHMENTS_CLOSING_INDEX = 3;
const STAFF_REFRESHMENTS_CLOSING_ACCRUAL_MUL = 1.5;

/**
 * First award threshold for a slot — staggered by staggerMs so two carts in a zone do not
 * stamp lastScoringHitAt in the same millisecond (see the mode's tiebreak note).
 * @param {BlueLightCfg} c
 * @param {number} slotIndex
 * @returns {number}
 */
function firstAwardMs(c, slotIndex) {
  return c.accrualMs + slotIndex * (c.staggerMs ?? 250);
}

/** @param {BlueLightCfg} c @returns {void} */
function resetAccrual(c) {
  for (let i = 0; i < 4; i += 1) {
    _occupants[i] = false;
    _msInside[i] = 0;
    _nextAtMs[i] = firstAwardMs(c, i);
  }
}

function clearLatchedArena() {
  _latchedArena.present = false;
  _latchedArena.spawnRingRadius = NaN;
  _latchedArena.spawnAngleOffset = NaN;
  _latchedArena.innerRadius = NaN;
  _latchedArena.deckRadius = NaN;
  _latchedArena.hasHazards = false;
  _latchedArena.arenaHalf = NaN;
  _latchedArena.acLaunchers = null;
  _latchedArena.squareHoles = null;
  _latchedArena.squareHalf = NaN;
  _latchedArena.circularKeepOuts = null;
  _latchedArena.boxKeepOuts = null;
  _latchedArena.isOnSurface = null;
  _latchedArena.hasDrivablePodium = false;
  _latchedArena.sampleFloorY = null;
}

/** @param {ReturnType<NonNullable<BlueLightDeps["getArenaZoneParams"]>> | undefined} arena */
function captureLatchedArena(arena) {
  if (!arena) {
    clearLatchedArena();
    return;
  }
  const h = arena.hazards ?? null;
  _latchedArena.present = true;
  _latchedArena.spawnRingRadius = arena.spawnRingRadius;
  _latchedArena.spawnAngleOffset = arena.spawnAngleOffset;
  _latchedArena.innerRadius = arena.innerRadius;
  _latchedArena.deckRadius = arena.deckRadius;
  _latchedArena.hasHazards = Boolean(h);
  _latchedArena.arenaHalf = h?.arenaHalf ?? NaN;
  _latchedArena.acLaunchers = h?.acLaunchers ?? null;
  _latchedArena.squareHoles = h?.squareHoles ?? null;
  _latchedArena.squareHalf = h?.squareHalf ?? NaN;
  _latchedArena.circularKeepOuts = h?.circularKeepOuts ?? null;
  _latchedArena.boxKeepOuts = h?.boxKeepOuts ?? null;
  _latchedArena.isOnSurface = h?.isOnSurface ?? null;
  _latchedArena.hasDrivablePodium = Boolean(h?.hasDrivablePodium);
  _latchedArena.sampleFloorY = h?.sampleFloorY ?? null;
}

/** @param {ReturnType<NonNullable<BlueLightDeps["getArenaZoneParams"]>> | undefined} arena */
function arenaChanged(arena) {
  if (!arena) return _latchedArena.present;
  if (!_latchedArena.present) return true;
  const h = arena.hazards ?? null;
  // * Compare fields rather than the `hazards` wrapper object: Simulation.getLevelHazards()
  // * allocates a fresh descriptor wrapper on every call.
  return !Object.is(arena.spawnRingRadius, _latchedArena.spawnRingRadius)
    || !Object.is(arena.spawnAngleOffset, _latchedArena.spawnAngleOffset)
    || !Object.is(arena.innerRadius, _latchedArena.innerRadius)
    || !Object.is(arena.deckRadius, _latchedArena.deckRadius)
    || Boolean(h) !== _latchedArena.hasHazards
    || !Object.is(h?.arenaHalf ?? NaN, _latchedArena.arenaHalf)
    || (h?.acLaunchers ?? null) !== _latchedArena.acLaunchers
    || (h?.squareHoles ?? null) !== _latchedArena.squareHoles
    || !Object.is(h?.squareHalf ?? NaN, _latchedArena.squareHalf)
    || (h?.circularKeepOuts ?? null) !== _latchedArena.circularKeepOuts
    || (h?.boxKeepOuts ?? null) !== _latchedArena.boxKeepOuts
    || (h?.isOnSurface ?? null) !== _latchedArena.isOnSurface
    || Boolean(h?.hasDrivablePodium) !== _latchedArena.hasDrivablePodium
    || (h?.sampleFloorY ?? null) !== _latchedArena.sampleFloorY;
}

/**
 * Round-start latch. Keyed on the phase entering RUNNING, NOT on `roundStartedAtMs`:
 * Solo pause/resume shifts `roundStartedAtMs` by the paused duration
 * (roundLifecycle.js `handleSoloPauseOverlay`), which would otherwise look like a brand
 * new round and wipe the zone mid-round.
 * @param {number} nowMs
 * @returns {void}
 */
function startRound(nowMs) {
  _lastTickMs = nowMs;
  _runningMs = 0;
  _schedule = [];
  _dwells = [];
  _variant = null;
  _zoneIndex = -1;
  _zoneOpenedMs = 0;
  _warnIndex = -1;
  _zone = null;
  _active = false;
  _occupants[0] = _occupants[1] = _occupants[2] = _occupants[3] = false;
  _view.count = 0;
  _view.variant = null;
  _view.closingShift = false;

  const c = cfg();
  _seed = deps?.getZoneSeed?.() ?? 0;
  _variant = !_seed ? (deps?.getMatchVariant?.() ?? null) : null;
  const rulesetId = normalizeRulesetId(deps?.getRulesetId?.());
  _latchedRuleset = rulesetId;
  clearLatchedArena();
  if (!c?.enabled || rulesetId !== RULESETS.blueLightSpecial.id) return;

  const arena = deps?.getArenaZoneParams?.();
  captureLatchedArena(arena);
  if (!arena) return;
  const candidates = buildZoneCandidates({
    spawnRingRadius: arena.spawnRingRadius,
    spawnAngleOffset: arena.spawnAngleOffset,
    innerRadius: arena.innerRadius,
    deckRadius: arena.deckRadius,
    radiusM: c.radiusM,
    candidateRingFraction: c.candidateRingFraction,
    clearFromHoleM: c.clearFromHoleM,
    clearFromEdgeM: c.clearFromEdgeM,
    hazards: arena.hazards,
  });
  if (candidates.length < 2) {
    // * Never turn a requested objective round into unexplained Classic scoring. Active arenas
    // * must provide at least two targets; custom/invalid geometry gets an explicit fallback.
    console.warn(`[mode] Blue Light Special needs two legal targets; found ${candidates.length}.`);
    deps?.onInvalidLayout?.();
    return;
  }

  const patrol = _seed ? null : deps?.getPatrol?.();
  const fan = !_seed && arena.hazards?.acLaunchers?.some(a => a.kind === "fan" && a.x === 0 && a.z === 0);
  if (patrol) {
    _schedule = patrol.map(([x, z]) => ({ x, z, label: fan && x === 0 && z === 0 ? "FAN" : labelFor(x, z) }));
    _active = true;
    resetAccrual(c);
    openZone(0, c);
    return;
  }

  const route = _seed ? null : deps?.getSoloRoute?.();
  const isRefreshments = _variant === "staffRefreshments";
  const count = isRefreshments
    ? STAFF_REFRESHMENTS_DWELL_FRACTIONS.length
    : route === "circuit" ? 6 : route === "cross" ? 5 : Math.max(1, c.zoneCount ?? 3);
  if (isRefreshments) {
    const roundDurationMs = CONFIG.round?.durationMs ?? ROUND_DURATION_MS;
    _dwells = STAFF_REFRESHMENTS_DWELL_FRACTIONS.map((frac) => roundDurationMs * frac);
  }
  if (route === "circuit" || route === "cross") {
    candidates.sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  }
  _schedule = [];
  let randomState = _seed;
  let last = -1;
  for (let i = 0; i < count; i += 1) {
    // Only Friends uses deterministic draws. Do not consume the global random stream.
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    let pick = Math.floor((_seed ? randomState / 4294967296 : Math.random()) * candidates.length);
    if (route === "circuit") pick = i % candidates.length;
    if (route === "cross") {
      const step = Math.floor(candidates.length / 2);
      pick = (Math.floor(i / 2) + (i % 2) * step) % candidates.length;
    }
    if (candidates.length > 1 && pick === last) pick = (pick + 1) % candidates.length;
    last = pick;
    _schedule.push(candidates[pick]);
  }

  // Keep the ordinary roof candidates clear of suction. Only this stop
  // intentionally overlaps the fan. Seeded Friends routes stay unchanged.
  if (fan) {
    _schedule[Math.floor(count / 2)] = { x: 0, z: 0, label: "FAN" };
  } else if (arena.hazards?.hasDrivablePodium && arena.spawnRingRadius > c.radiusM) {
    _schedule[Math.floor(count / 2)] = { x: 0, z: 0, label: "CENTER" };
  }
  _active = true;
  resetAccrual(c);
  openZone(0, c);
}

/**
 * @param {number} index
 * @param {BlueLightCfg} c
 * @returns {void}
 */
function openZone(index, c) {
  _zoneIndex = index;
  _zone = _schedule[index] ?? null;
  _zoneY = _zone ? (deps?.getFloorY?.(_zone.x, _zone.z) ?? 0) : 0;
  _zoneOpenedMs = _runningMs;
  _warnIndex = -1;
  resetAccrual(c);
}

/**
 * Update the warning for the upcoming target. Movement is handled by advanceAndCredit so
 * elapsed time can be split at the exact boundary instead of being credited to the new site.
 * @param {BlueLightCfg} c
 * @returns {void}
 */
function refreshZoneWarning(c) {
  const nextIndex = _zoneIndex + 1;
  if (nextIndex >= _schedule.length) return;
  const elapsed = _runningMs - _zoneOpenedMs;
  const warnAt = Math.max(0, dwellMsFor(c) - (c.warnLeadMs ?? 0));
  if (_warnIndex !== nextIndex && elapsed >= warnAt) _warnIndex = nextIndex;
}

/** @param {BlueLightCfg} c @returns {boolean} */
function moveZoneIfDue(c) {
  const nextIndex = _zoneIndex + 1;
  if (nextIndex >= _schedule.length) return false;
  if (_runningMs - _zoneOpenedMs < dwellMsFor(c)) return false;
  openZone(nextIndex, c);
  return true;
}

/**
 * Advance the schedule by all observed running time, but cap occupancy credit separately.
 * Credit is allocated from the start of the frame interval and split at every zone boundary:
 * a 100 ms tick that straddles a move cannot donate the whole tick to the new target.
 *
 * @param {number} elapsedMs Uncapped running-time delta for the schedule.
 * @param {BlueLightCfg} c
 * @returns {void}
 */
function advanceAndCredit(elapsedMs, c) {
  let scheduleRemaining = elapsedMs;
  let creditRemaining = Math.min(elapsedMs, MAX_TICK_MS);
  let guard = 0;

  while (scheduleRemaining > 0 && _active && _zone && guard <= _schedule.length) {
    guard += 1;
    const hasNext = _zoneIndex + 1 < _schedule.length;
    const elapsed = _runningMs - _zoneOpenedMs;
    const untilBoundary = hasNext ? Math.max(0, dwellMsFor(c) - elapsed) : Infinity;

    if (untilBoundary <= 0) {
      moveZoneIfDue(c);
      continue;
    }

    const step = Math.min(scheduleRemaining, untilBoundary);
    const creditStep = Math.min(step, creditRemaining);
    _runningMs += step;
    scheduleRemaining -= step;
    if (creditStep > 0) {
      creditOccupancy(creditStep, c);
      creditRemaining -= creditStep;
    }
  }

  // * A tick ending exactly on the boundary opens the new zone with zero post-move credit.
  moveZoneIfDue(c);
  refreshZoneWarning(c);
}

/** @param {any} cart @returns {{ x: number, z: number, y?: number } | null} */
function cartPlanarPosition(cart) {
  if (!cart) return null;
  if (typeof cart.body?.translation === "function") return cart.body.translation();
  // * Test doubles and already-sampled carts read as a plain { x, y, z }.
  if (typeof cart.x === "number" && typeof cart.z === "number") return cart;
  return null;
}

/**
 * Host scoring for one tick. Batches every slot that crossed its threshold into ONE
 * addScores commit (one subscriber pass, one leader evaluation — see gameStore.addScores).
 * @param {number} dt
 * @param {BlueLightCfg} c
 * @returns {void}
 */
function creditOccupancy(dt, c) {
  const carts = deps?.getAllCarts?.() ?? [];
  const fallY = CONFIG.physics?.fall?.yThreshold ?? -10;
  const r2 = c.radiusM * c.radiusM;
  /** @type {Array<[number, number]>} */
  const awards = [];

  for (let i = 0; i < 4; i += 1) {
    const pos = cartPlanarPosition(carts[i]);
    let inside = false;
    if (pos && _zone) {
      const dx = pos.x - _zone.x;
      const dz = pos.z - _zone.z;
      const falling = typeof pos.y === "number" && pos.y < fallY;
      inside = !falling && dx * dx + dz * dz <= r2;
    }
    _occupants[i] = inside;
    // * Presence is cumulative for the whole zone (playtest 2026-12: "I was in the zone and
    // * got nothing"). Driving through the ring still pays; holding it pays fastest. The
    // * accumulator only clears when the zone moves (openZone → resetAccrual).
    if (!inside) continue;
    const closingShift = _variant === "staffRefreshments" && _zoneIndex >= STAFF_REFRESHMENTS_CLOSING_INDEX;
    _msInside[i] += closingShift ? dt * STAFF_REFRESHMENTS_CLOSING_ACCRUAL_MUL : dt;
    if (_msInside[i] >= _nextAtMs[i]) {
      const points = Math.max(1, Math.round(c.pointsPerAward ?? 1));
      awards.push([i, points]);
      _nextAtMs[i] += c.accrualMs;
    }
  }

  if (awards.length === 0) return;
  if (!deps?.getIsHost?.()) return; // guests never own the score (wave 2 mirror only)
  deps.addScores?.(awards);
  if (c.grantsCargo) deps.grantCargo?.(awards);
}

/**
 * @param {BlueLightCfg} c
 * @returns {void}
 */
function refreshView(c) {
  if (!_active || _zoneIndex < 0 || !_zone) {
    _view.count = 0;
    _view.variant = null;
    _view.closingShift = false;
    return;
  }
  const dwellMs = dwellMsFor(c);
  const elapsed = _runningMs - _zoneOpenedMs;
  _view.variant = _variant;
  _view.closingShift = _variant === "staffRefreshments" && _zoneIndex >= STAFF_REFRESHMENTS_CLOSING_INDEX;
  _view.zoneLabel = _zone.label;
  _view.zoneX = _zone.x;
  _view.zoneY = _zoneY;
  _view.zoneZ = _zone.z;
  _view.index = _zoneIndex;
  _view.count = _schedule.length;
  _view.remainingMs = Math.max(0, dwellMs - elapsed);
  _view.dwellMs = dwellMs;
  let mask = 0;
  for (let i = 0; i < 4; i += 1) {
    if (_occupants[i]) mask |= 1 << i;
  }
  _view.occupantsMask = mask;
  const localSlot = _localSlotIndex;
  const firstThreshold = firstAwardMs(c, localSlot);
  const nextThreshold = _nextAtMs[localSlot];
  // * The first segment includes this slot's award stagger. Later segments are exactly
  // * accrualMs long; subtracting that previous threshold keeps the post-award bar at zero.
  const previousThreshold = nextThreshold > firstThreshold
    ? nextThreshold - c.accrualMs
    : 0;
  const segmentMs = Math.max(1, nextThreshold - previousThreshold);
  _view.personalInside = Boolean(_occupants[localSlot]);
  _view.personalProgress01 = Math.max(0, Math.min(1,
    (_msInside[localSlot] - previousThreshold) / segmentMs,
  ));
  const remainingAccrualMs = Math.max(0, nextThreshold - _msInside[localSlot]);
  _view.personalRemainingMs = _view.closingShift
    ? remainingAccrualMs / STAFF_REFRESHMENTS_CLOSING_ACCRUAL_MUL
    : remainingAccrualMs;
  const next = _warnIndex >= 0 ? _schedule[_warnIndex] : null;
  if (next) {
    _view.nextLabel = next.label;
    _view.nextX = next.x;
    _view.nextY = deps?.getFloorY?.(next.x, next.z) ?? _zoneY;
    _view.nextZ = next.z;
    _view.warnRemainingMs = Math.max(0, dwellMs - elapsed);
  } else {
    _view.nextLabel = null;
    _view.warnRemainingMs = null;
  }
}

/**
 * Per-frame tick — call from frameVisuals after gameFlow has updated the round.
 * @param {number} nowMs performance.now()
 * @param {number} [localSlotIndex=0] Local human slot for the personal HUD progress fields.
 * @returns {void}
 */
export function updateBlueLight(nowMs, localSlotIndex = 0) {
  _localSlotIndex = Number.isInteger(localSlotIndex) && localSlotIndex >= 0 && localSlotIndex < 4
    ? localSlotIndex
    : 0;
  const c = cfg();
  const state = gameStore.getState();
  const running = state.roundPhase === RoundPhase.RUNNING;

  if (!running) {
    // * Lobby / countdown / podium: no view, and the next RUNNING frame starts a fresh round.
    _roundActive = false;
    _active = false;
    _view.count = 0;
    _lastTickMs = nowMs;
    return;
  }

  // * First RUNNING frame of a round re-inits everything, including whether this round is
  // * Blue Light at all. (Pause keeps the phase at RUNNING and stops the frame loop — see
  // * `shouldSkipTiming` in gameBoot — so a pause never restarts the round.)
  // * Guests also re-latch if ruleset/seed/arena arrive or change after RUNNING began
  // * (late hello/gameStart/round ordering or async arena swap), preventing a permanent
  // * no-zone or wrong-arena lockout for the rest of the round.
  const isGuest = !deps?.getIsHost?.();
  const shouldRelatch = !_roundActive || (
    isGuest && (
      normalizeRulesetId(deps?.getRulesetId?.()) !== _latchedRuleset
      || (deps?.getZoneSeed?.() ?? 0) !== _seed
      || (c?.enabled && _latchedRuleset === RULESETS.blueLightSpecial.id
        && arenaChanged(deps?.getArenaZoneParams?.()))
    )
  );
  if (shouldRelatch) {
    startRound(nowMs);
    _roundActive = true;
  }

  if (!c?.enabled || !_active) {
    _view.count = 0;
    _lastTickMs = nowMs;
    return;
  }

  // Guests display confirmed accrual. Promotion resumes from this same state.
  if (_seed && !deps?.getIsHost()) {
    _lastTickMs = nowMs;
    refreshView(c);
    return;
  }
  const rawDt = nowMs - _lastTickMs;
  const elapsedMs = Math.max(0, Number.isFinite(rawDt) ? rawDt : 0);
  _lastTickMs = nowMs;
  if (elapsedMs <= 0) {
    refreshView(c);
    return;
  }

  // * Slow frames still advance the real schedule. Only occupancy is capped, so a frozen
  // * tab cannot bank unobserved points. Solo pause shifts _lastTickMs on resume.
  advanceAndCredit(elapsedMs, c);
  refreshView(c);

  // * DEV-only read handle (same shape as cargoLoad's `window.__cartClashCargo`) so a
  // * playtest harness can see why a cart is or is not banking points.
  if (import.meta.env.DEV && typeof window !== "undefined") {
    window.__cartClashZone ??= () => ({
      active: _active,
      zone: _zone,
      runningMs: _runningMs,
      msInside: [..._msInside],
      nextAtMs: [..._nextAtMs],
    });
  }
}

// Compact, complete state on the existing ordered-by-sequence host snapshot.
// No score deltas travel here. The regular score stream is authoritative.
export function getZoneWireState() {
  if (!_seed || !_active || !_roundActive || !deps?.getIsHost()) return null;
  let mask = 0;
  for (let i = 0; i < 4; i++) if (_occupants[i]) mask |= 1 << i;
  return [_seed, Math.floor(_runningMs), mask, ..._msInside.map(Math.floor), ..._nextAtMs];
}

/** @param {number[]} data */
export function applyZoneWireState(data) {
  const c = cfg();
  if (!c || deps?.getIsHost() || !Array.isArray(data) || data.length !== 11
    || !data.every((n) => Number.isFinite(n) && n >= 0) || data[2] > 15) return;
  const liveSeed = deps?.getZoneSeed?.() ?? 0;
  // * Self-heal if a host zone snapshot arrives before the first RUNNING frame or after
  // * a late ruleset/seed/arena arrival latched `_roundActive` without the matching seed.
  if (
    gameStore.getState().roundPhase === RoundPhase.RUNNING
    && liveSeed > 0
    && data[0] === liveSeed
    && (!_roundActive || !_active || _seed !== liveSeed)
  ) {
    startRound(typeof performance !== "undefined" ? performance.now() : 0);
    _roundActive = true;
  }
  if (!_seed || !_active || !_roundActive || data[0] !== _seed || data[1] < _runningMs) return;
  const dwell = dwellMsFor(c);
  const index = Math.min(_schedule.length - 1, Math.floor(data[1] / dwell));
  const opened = index * dwell;
  for (let i = 0; i < 4; i++) {
    const inside = data[i + 3];
    const next = data[i + 7];
    if (inside > data[1] - opened + 1 || next <= inside ||
        next < firstAwardMs(c, i) || (next - firstAwardMs(c, i)) % c.accrualMs !== 0) return;
  }
  _runningMs = data[1];
  if (index !== _zoneIndex) {
    openZone(index, c);
    _zoneOpenedMs = opened;
  }
  for (let i = 0; i < 4; i++) {
    _occupants[i] = Boolean(data[2] & (1 << i));
    _msInside[i] = data[3 + i];
    _nextAtMs[i] = data[7 + i];
  }
  refreshZoneWarning(c);
  refreshView(c);
}

/**
 * Live HUD/world view for the current frame, or null when the mode is not scoring.
 * Returns the shared scratch object — read it this frame, do not retain it.
 * @returns {typeof _view | null}
 */
export function getBlueLightView() {
  return _view.count > 0 ? _view : null;
}

/** Snapshot of zone accrual progress — test seam, read-only copy. */
export function getBlueLightAccrualForTest() {
  return { msInside: [..._msInside], nextAtMs: [..._nextAtMs], runningMs: _runningMs };
}

/**
 * ROADMAP MODE-01: "Only carts inside score." While a Blue Light round is live this is 0, so
 * buildKOEvent computes a zero reward: ring-outs still launch, spill and feed, they just do
 * not score. Classic and rounds without two legal targets return 1.
 * @returns {number}
 */
export function getRulesetKoRewardMultiplier() {
  return _active ? 0 : 1;
}

/**
 * Solo pause compensation, called beside the round-clock/directive shifts on resume.
 * The schedule uses full observed frame deltas, so the paused span must be removed from
 * the next delta explicitly; occupancy remains capped independently.
 * @param {number} deltaMs Paused duration in performance.now() milliseconds.
 * @returns {void}
 */
export function shiftBlueLightTimersBy(deltaMs) {
  if (_roundActive && Number.isFinite(deltaMs)) _lastTickMs += deltaMs;
}

/** Test seam — forget the latched round so the next tick starts fresh. */
export function resetBlueLightForTest() {
  initBlueLight(deps ?? /** @type {any} */ ({}));
  _roundActive = false;
  _active = false;
  _schedule = [];
  _dwells = [];
  _variant = null;
  _zoneIndex = -1;
  _zone = null;
  _runningMs = 0;
  _lastTickMs = 0;
  _seed = 0;
  _latchedRuleset = RULESETS.classic.id;
  clearLatchedArena();
  _warnIndex = -1;
  _zoneOpenedMs = 0;
  _view.count = 0;
  _view.variant = null;
  _view.closingShift = false;
  _occupants[0] = _occupants[1] = _occupants[2] = _occupants[3] = false;
  _msInside[0] = _msInside[1] = _msInside[2] = _msInside[3] = 0;
  _nextAtMs[0] = _nextAtMs[1] = _nextAtMs[2] = _nextAtMs[3] = 0;
}
