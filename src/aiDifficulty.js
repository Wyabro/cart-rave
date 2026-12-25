/**
 * aiDifficulty.js — Easy / Medium / Hard decision-quality tiers for NPC AI.
 *
 * Medium is the FEEL-DAY-1 baseline (not a no-op identity; quickplay pins here).
 * Easy dials down; Hard dials up. Personalities stay intact — mods scale how
 * sharply each executes. No physics / speed / scoring cheats.
 */

/** @typedef {"easy" | "medium" | "hard"} AiDifficulty */

/** @type {ReadonlyArray<AiDifficulty>} */
const DIFFICULTIES = Object.freeze(["easy", "medium", "hard"]);

export const DEFAULT_SOLO = /** @type {AiDifficulty} */ ("medium");
export const QUICKPLAY_FIXED = /** @type {AiDifficulty} */ ("medium");

/** Hard-tier steerGainMax ceiling — stops Chaotic Hard from sitting at 2.2. */
export const HARD_STEER_GAIN_MAX_CAP = 1.85;

/**
 * AI-DAY-1: max planar meters of intercept lead so proximity gates (8 m hunt /
 * 9 m pause / Hard 6 m disengage) still see a nearby body when the human is fast.
 */
export const AI_LEAD_DIST_CAP_M = 4.5;

/** @type {Readonly<Record<AiDifficulty, number>>} */
const LEAD_TIME_S = Object.freeze({
  easy: 0.35,
  medium: 0.55,
  hard: 0.70,
});

/**
 * AI-DAY-1 lever 2: scale for edge-aware chase-weight bonus (Easy off).
 * Multiplies into max bonus — not a multi-human ranking reweight.
 * @type {Readonly<Record<AiDifficulty, number>>}
 */
const EDGE_CHASE_WEIGHT_MUL = Object.freeze({
  easy: 0,
  medium: 0.55,
  hard: 1.0,
});

/**
 * NPC charged attacks need more runway and cleaner aim than instant chase nitro.
 * Higher difficulties recognise more valid charge windows; boost physics stays shared.
 * @type {Readonly<Record<AiDifficulty, Readonly<{ minDistance: number, maxDistance: number, maxAngleDeg: number }>>>}
 */
const NPC_CHARGED_ATTACK_ENVELOPES = Object.freeze({
  // * NPC-BOOST-2: the first windows were so narrow that a charge almost never
  // * began in a real round. Easy still needs more runway and cleaner aim, while
  // * Medium / Hard recognise progressively more safe attack opportunities.
  easy: Object.freeze({ minDistance: 9, maxDistance: 12, maxAngleDeg: 20 }),
  medium: Object.freeze({ minDistance: 8, maxDistance: 12, maxAngleDeg: 25 }),
  hard: Object.freeze({ minDistance: 7, maxDistance: 12, maxAngleDeg: 30 }),
});

/** Max humanWeight add when edgeBias=1 and mul=1 (Hard on the lip). */
export const EDGE_CHASE_BONUS_MAX = 0.22;

/**
 * @typedef {object} DifficultyMods
 * @property {number} decisionIntervalMul
 * @property {number} randomStopMul
 * @property {number} humanWeightOffset
 * @property {number} humanWeightClamp
 * @property {number} npcRamCommitMul
 * @property {number} humanBoostCommitMul Scales the solo chance to boost at the player, per opportunity
 * @property {number} stuckWindowMs
 * @property {number} edgeSaveHopMul
 * @property {number} reachOuterNudge
 * @property {number} podiumContestMsMul
 * @property {number} hopAlignmentDotMin
 * @property {number} boostAlignmentAngleDegDelta
 * @property {number} trailChaseMul
 * @property {boolean} hardSteerTopHalf
 * @property {boolean} hardTactics
 */

/** @type {Readonly<Record<AiDifficulty, Readonly<DifficultyMods>>>} */
const DIFFICULTY_MODS = Object.freeze({
  // * AI-EASY-SOFTEN-1: decisions are 10% slower than the previous Easy tuning.
  easy: Object.freeze({
    decisionIntervalMul: 1.584,
    randomStopMul: 1.73,
    humanWeightOffset: -0.115,
    humanWeightClamp: 0.95,
    npcRamCommitMul: 0.65,
    humanBoostCommitMul: 0.35,
    stuckWindowMs: 1610,
    edgeSaveHopMul: 0.55,
    reachOuterNudge: -0.023,
    podiumContestMsMul: 1.0,
    hopAlignmentDotMin: 0.35,
    boostAlignmentAngleDegDelta: 0,
    trailChaseMul: 1.0,
    hardSteerTopHalf: false,
    hardTactics: false,
  }),
  // * Medium — FEEL-DAY-1 baseline (not personality identity). Quickplay pins here.
  medium: Object.freeze({
    decisionIntervalMul: 1.0,
    randomStopMul: 1.0,
    humanWeightOffset: 0.06,
    humanWeightClamp: 0.95,
    npcRamCommitMul: 1.18,
    humanBoostCommitMul: 0.6,
    stuckWindowMs: 1100,
    edgeSaveHopMul: 1.0,
    reachOuterNudge: 0,
    podiumContestMsMul: 1.0,
    hopAlignmentDotMin: 0.35,
    boostAlignmentAngleDegDelta: 0,
    trailChaseMul: 1.0,
    hardSteerTopHalf: false,
    hardTactics: false,
  }),
  // * Hard — ~15% sharper than the first B1 pass + Hard-only tactics flag.
  hard: Object.freeze({
    decisionIntervalMul: 0.48,
    randomStopMul: 0,
    humanWeightOffset: 0.23,
    humanWeightClamp: 0.98,
    npcRamCommitMul: 1.84,
    humanBoostCommitMul: 0.95,
    stuckWindowMs: 565,
    edgeSaveHopMul: 2.53,
    reachOuterNudge: 0.023,
    podiumContestMsMul: 1.5,
    hopAlignmentDotMin: 0.22,
    boostAlignmentAngleDegDelta: -12,
    trailChaseMul: 0.78,
    hardSteerTopHalf: true,
    hardTactics: true,
  }),
});

/**
 * @param {unknown} id
 * @param {AiDifficulty} [fallback]
 * @returns {AiDifficulty}
 */
export function normalizeDifficulty(id, fallback = DEFAULT_SOLO) {
  if (typeof id === "string") {
    const key = id.trim().toLowerCase();
    if ((/** @type {readonly string[]} */ (DIFFICULTIES)).includes(key)) {
      return /** @type {AiDifficulty} */ (key);
    }
  }
  return fallback;
}

/**
 * Room difficulty for a play mode. Quickplay is always Medium and never writes store.
 * @param {"solo" | "friends" | "quickplay" | string | null | undefined} mode
 * @param {AiDifficulty | string | null | undefined} stored
 * @returns {AiDifficulty}
 */
export function resolveRoomDifficulty(mode, stored) {
  if (mode === "quickplay") return QUICKPLAY_FIXED;
  return normalizeDifficulty(stored, DEFAULT_SOLO);
}

/**
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {Readonly<DifficultyMods>}
 */
export function getDifficultyMods(difficulty) {
  const id = normalizeDifficulty(difficulty, "medium");
  return DIFFICULTY_MODS[id];
}

/**
 * @typedef {object} PersonalityProfile
 * @property {string} name
 * @property {number} humanWeight
 * @property {number} patrolWeight
 * @property {number} wanderWeight
 * @property {number} decisionIntervalMin
 * @property {number} decisionIntervalMax
 * @property {number} steerGainMin
 * @property {number} steerGainMax
 * @property {number} npcRamCommitChance
 */

/**
 * Apply difficulty multipliers to a personality profile (returns a new object).
 * Medium is the FEEL-DAY-1 baseline (not a no-op identity); Easy dials down, Hard up.
 * @param {PersonalityProfile} profile
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {PersonalityProfile}
 */
export function applyPersonalityMods(profile, difficulty) {
  const mods = getDifficultyMods(difficulty);
  let humanWeight = profile.humanWeight + mods.humanWeightOffset;
  humanWeight = Math.max(0.35, Math.min(mods.humanWeightClamp, humanWeight));

  let decisionIntervalMin = profile.decisionIntervalMin * mods.decisionIntervalMul;
  let decisionIntervalMax = profile.decisionIntervalMax * mods.decisionIntervalMul;
  if (decisionIntervalMax < decisionIntervalMin) {
    decisionIntervalMax = decisionIntervalMin;
  }

  let steerGainMin = profile.steerGainMin;
  let steerGainMax = profile.steerGainMax;
  if (mods.hardSteerTopHalf) {
    const mid = (steerGainMin + steerGainMax) * 0.5;
    steerGainMin = mid;
    steerGainMax = Math.min(HARD_STEER_GAIN_MAX_CAP, steerGainMax);
    if (steerGainMin > steerGainMax) steerGainMin = steerGainMax;
  }

  const npcRamCommitChance = Math.max(
    0,
    Math.min(1, profile.npcRamCommitChance * mods.npcRamCommitMul),
  );

  // * Easy: nudge wander/patrol up slightly by shrinking human share already done via offset.
  // * Weights are used as relative rolls — no forced renormalize required.
  return {
    name: profile.name,
    humanWeight,
    patrolWeight: profile.patrolWeight,
    wanderWeight: profile.wanderWeight,
    decisionIntervalMin,
    decisionIntervalMax,
    steerGainMin,
    steerGainMax,
    npcRamCommitChance,
  };
}

/** How long one boost / hop decision stands before the bot may reconsider. */
export const NPC_CHANCE_WINDOW_MS = 1000;

/**
 * Rolls a bot's chance once per opportunity. The boost and hop checks run every
 * frame, so a fresh roll per frame turned an 11% chance into a near certainty and
 * erased the gap between difficulties and personalities.
 *
 * @param {any} npc Cart that carries its own rolls.
 * @param {string} key Decision being made.
 * @param {number} nowMs
 * @param {number} chance 0..1 for the whole window.
 * @returns {boolean}
 */
export function rollNpcChance(npc, key, nowMs, chance) {
  const rolls = (npc.aiChanceRolls ??= {});
  let entry = rolls[key];
  if (!entry || !(nowMs - entry.atMs >= 0 && nowMs - entry.atMs < NPC_CHANCE_WINDOW_MS)) {
    entry = rolls[key] = { atMs: nowMs, value: Math.random() };
  }
  return entry.value < chance;
}

/**
 * Base random-stop chances (Classic / Backrooms) scaled by difficulty.
 * Medium keeps 0.04 / 0.02.
 * @param {boolean} isBackrooms
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getRandomStopChance(isBackrooms, difficulty) {
  const base = isBackrooms ? 0.02 : 0.04;
  return base * getDifficultyMods(difficulty).randomStopMul;
}

/**
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getStuckWindowMs(difficulty) {
  return getDifficultyMods(difficulty).stuckWindowMs;
}

/**
 * @param {number} baseReachOuter
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getReachOuter(baseReachOuter, difficulty) {
  return baseReachOuter + getDifficultyMods(difficulty).reachOuterNudge;
}

/**
 * @param {number} baseContestMs
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getPodiumContestMs(baseContestMs, difficulty) {
  return baseContestMs * getDifficultyMods(difficulty).podiumContestMsMul;
}

/**
 * @param {number} baseEdgeSaveChance
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getEdgeSaveHopChance(baseEdgeSaveChance, difficulty) {
  return Math.min(1, baseEdgeSaveChance * getDifficultyMods(difficulty).edgeSaveHopMul);
}

/**
 * @param {number} baseDotMin
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getHopAlignmentDotMin(baseDotMin, difficulty) {
  const mods = getDifficultyMods(difficulty);
  // * Hard uses its own loosened gate; Easy/Medium keep the CONFIG base.
  if (mods.hardTactics) return mods.hopAlignmentDotMin;
  return baseDotMin;
}

/**
 * @param {number} baseAngleDeg
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getBoostAlignmentAngleDeg(baseAngleDeg, difficulty) {
  return Math.max(5, baseAngleDeg + getDifficultyMods(difficulty).boostAlignmentAngleDegDelta);
}

/**
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {Readonly<{ minDistance: number, maxDistance: number, maxAngleDeg: number }>}
 */
export function getNpcChargedAttackEnvelope(difficulty) {
  const id = normalizeDifficulty(difficulty, DEFAULT_SOLO);
  return NPC_CHARGED_ATTACK_ENVELOPES[id];
}

/**
 * Resolve the NPC action after the shared range, safety, and normal aim gates pass.
 * @param {number} distance
 * @param {number} angleDeg
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {"charge" | "instant"}
 */
export function resolveNpcBoostMode(distance, angleDeg, difficulty) {
  const envelope = getNpcChargedAttackEnvelope(difficulty);
  return distance >= envelope.minDistance
    && distance <= envelope.maxDistance
    && angleDeg <= envelope.maxAngleDeg
    ? "charge"
    : "instant";
}

/**
 * Solo rubberband trailChaseMul scale (Hard eases off less when human trails:
 * scales the ease-off delta (1 - base) rather than multiplying base downward).
 * @param {number} base
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getTrailChaseMul(base, difficulty) {
  const easeMul = getDifficultyMods(difficulty).trailChaseMul;
  return 1 - (1 - base) * easeMul;
}

/**
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {boolean}
 */
export function isHardTactics(difficulty) {
  return getDifficultyMods(difficulty).hardTactics;
}

/**
 * AI-DAY-1: intercept lead time (seconds of velocity look-ahead) by difficulty.
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getAiLeadTimeS(difficulty) {
  const id = normalizeDifficulty(difficulty, DEFAULT_SOLO);
  return LEAD_TIME_S[id];
}

/**
 * Clamp planar lead displacement so a fast human's led point stays near the body.
 * @param {number} dx
 * @param {number} dz
 * @param {number} [capM]
 * @returns {{ x: number, z: number }}
 */
export function clampAiLeadDisplacement(dx, dz, capM = AI_LEAD_DIST_CAP_M) {
  const len = Math.hypot(dx, dz);
  if (!(len > capM) || len < 1e-8) return { x: dx, z: dz };
  const s = capM / len;
  return { x: dx * s, z: dz * s };
}

/**
 * AI-DAY-1 lever 2: edge chase-weight mul (0 = Easy / off).
 * @param {AiDifficulty | string | null | undefined} difficulty
 * @returns {number}
 */
export function getEdgeChaseWeightMul(difficulty) {
  const id = normalizeDifficulty(difficulty, DEFAULT_SOLO);
  return EDGE_CHASE_WEIGHT_MUL[id];
}

/**
 * Pure edge-aware chase/patrol adjust (solo-effective — raises hunt weight, never ranks humans).
 * @param {object} args
 * @param {number} args.humanWeight
 * @param {number} args.patrolWeight
 * @param {number} args.edgeBias 0..1 from getEdgeVictimBias
 * @param {number} args.mul getEdgeChaseWeightMul
 * @param {boolean} [args.isSuddenDeath] halves bonus so SD bloodhound does not stack
 * @param {number} [args.bonusMax]
 * @returns {{ humanWeight: number, patrolWeight: number }}
 */
export function applyEdgeChaseWeights({
  humanWeight,
  patrolWeight,
  edgeBias,
  mul,
  isSuddenDeath = false,
  bonusMax = EDGE_CHASE_BONUS_MAX,
}) {
  const m = Number(mul) || 0;
  const bias = Math.max(0, Math.min(1, Number(edgeBias) || 0));
  if (!(m > 0) || !(bias > 0)) {
    return { humanWeight, patrolWeight };
  }
  const sdScale = isSuddenDeath ? 0.5 : 1;
  const bonus = bias * m * bonusMax * sdScale;
  const nextHuman = Math.min(0.97, humanWeight + bonus);
  const nextPatrol = Math.max(0.04, patrolWeight * (1 - 0.35 * bias * m * sdScale));
  return { humanWeight: nextHuman, patrolWeight: nextPatrol };
}

/** How long a bot stays on a long chase before it may lose interest. @type {Readonly<Record<AiDifficulty, number>>} */
const CHASE_COMMIT_MS = Object.freeze({ easy: 1500, medium: 3000, hard: 5000 });

/** @param {AiDifficulty | string | null | undefined} difficulty @returns {number} */
export function getChaseCommitMs(difficulty) {
  return CHASE_COMMIT_MS[normalizeDifficulty(difficulty, DEFAULT_SOLO)];
}

/** How long a bot drives clear after a ram before it hunts again. @type {Readonly<Record<AiDifficulty, number>>} */
const RUN_UP_MS = Object.freeze({ easy: 4000, medium: 3500, hard: 2600 });

/** @param {AiDifficulty | string | null | undefined} difficulty @returns {number} */
export function getRunUpMs(difficulty) {
  return RUN_UP_MS[normalizeDifficulty(difficulty, DEFAULT_SOLO)];
}

/**
 * Blue Light Special plan per difficulty. Milliseconds are [min, max] and rolled per bot,
 * so the ring empties in ones and twos rather than all at once. `mapBreakMs` replaces
 * `breakMs` under the new driver (src/bots/driver.js), whose bots lose less ring time to
 * falls and wrong turns.
 * @type {Readonly<Record<AiDifficulty, Readonly<{
 *   reactMs: readonly number[], holdMs: readonly number[],
 *   breakMs: readonly number[], mapBreakMs: readonly number[],
 *   previewMs: number, defendReach: number, ramSpeed: number,
 * }>>>}
 */
const ZONE_PLAY = Object.freeze({
  // * Easy: reaches a new ring late, wanders off for a while and lets rivals stay.
  easy: Object.freeze({ reactMs: [1800, 3800], holdMs: [6000, 10000], breakMs: [4500, 7500],
    mapBreakMs: [7500, 11500], previewMs: 0, defendReach: 0.5, ramSpeed: 6 }),
  medium: Object.freeze({ reactMs: [200, 1000], holdMs: [14000, 22000], breakMs: [2000, 3500],
    mapBreakMs: [6500, 9500], previewMs: 2000, defendReach: 1, ramSpeed: 8 }),
  // * Hard: never leaves the ring by choice and hits intruders at full ram strength.
  hard: Object.freeze({ reactMs: [0, 0], holdMs: [Infinity, Infinity], breakMs: [0, 0],
    mapBreakMs: [0, 0], previewMs: 2000, defendReach: 1.1, ramSpeed: 12 }),
});

/** @param {AiDifficulty | string | null | undefined} difficulty */
export function getZonePlay(difficulty) {
  return ZONE_PLAY[normalizeDifficulty(difficulty, DEFAULT_SOLO)];
}

/** Session-active difficulty the host AI brain reads (latched by netcode/main). */
let _activeAiDifficulty = /** @type {AiDifficulty} */ (DEFAULT_SOLO);

/**
 * Host/session latch for the AI brain. Mirrors room adopt; not a persistence write.
 * @param {AiDifficulty | string | null | undefined} difficulty
 */
export function setActiveAiDifficulty(difficulty) {
  _activeAiDifficulty = normalizeDifficulty(difficulty, DEFAULT_SOLO);
}

/** @returns {AiDifficulty} */
export function getActiveAiDifficulty() {
  return _activeAiDifficulty;
}
