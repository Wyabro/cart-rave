// koEvent.js — the canonical KO Event: one structured record of a cart falling out of the
// arena, consumed by every downstream reactor (score, kill feed, announcer, challenges, VFX,
// stats). See docs/scoring-event-system.md. Points are one output (`reward.total`), not the
// whole story.
//
// Leaf module by design: no app-graph imports, so the scoring/event logic stays unit-testable
// in isolation (importing the full gameFlow graph pulls in THREE + a config↔utils init cycle).

/** Self-death verb used only when no hud verb-picker is wired (defensive; unused in-game). */
const SELF_DEATH_VERB_FALLBACK = "FELL OFF";

/**
 * The subset of GameFlowDeps that buildKOEvent reads. Kept minimal so the leaf module has no
 * dependency on the full gameFlow wiring.
 *
 * @typedef {any} KOEventDeps
 * @property {() => { startedAtMs: number, isSuddenDeath: boolean }} getRoundState
 * @property {() => Record<number, number>} getRoundScores
 * @property {() => Map<number, { attackerSlotIndex: number, wasCritical: boolean, impactSpeed: number, fromPodium?: boolean, timestamp: number }>} getLastHitBy
 * @property {() => Array<any>} getAllCarts
 * @property {() => Array<any>} [getNetSlots]
 * @property {() => number} getLocalSlotIndex
 * @property {any} CONFIG
 * @property {any | null | undefined} [hud]
 * @property {(tier: number, expiryMs: number) => void} [setLocalCombo]
 * @property {(p: { x: number, y: number, z: number }) => string | null} [classifyKillZone]
 *   Active-level kill-zone classifier ("corner_void" on Storerooms void footprints).
 * @property {() => number} [getDirectiveKoRewardMultiplier]
 *   Living Store directive KO-reward multiplier (1 when no directive is active).
 *   Injected as a dep to keep this module a leaf; the falls[] wire carries the boosted
 *   reward to clients, so non-hosts never need directive state for scoring display.
 * @property {() => number} [getRulesetKoRewardMultiplier]
 *   Match-rules KO-reward multiplier. 0 under MODE-01 Blue Light Special — "Only carts inside
 *   score" — so a ring-out still launches, spills and feeds but pays nothing. 1 otherwise.
 */

/**
 * The canonical record of a cart falling out of the arena — the single structured event every
 * downstream reactor (score, kill feed, announcer, challenges, VFX, stats) consumes. Points are
 * one output (`reward.total`), not the whole story.
 *
 * @typedef {any} KOEvent
 * @property {number} victimSlotIndex Slot of the cart that fell.
 * @property {number | null} attackerSlotIndex Crediting attacker slot, or null for a
 *   self/environmental fall (no qualifying recent ram).
 * @property {boolean} isKill Convenience flag — true iff `attackerSlotIndex != null`.
 * @property {"center_hole" | "corner_void" | "outer_edge" | "self" | "sudden_death"} cause How the KO happened.
 * @property {boolean} wasCritical Crediting ram counted as critical — a fast ram, i.e.
 *   `impactSpeed >= CONFIG.scoring.criticalVelocityThreshold` (decision D1, set at hit time).
 * @property {boolean} victimWasLeader Victim held the sole score lead at fall time (drives the
 *   leader reward and lets announcer/VFX react without re-scanning scores).
 * @property {string | null} victimKind Victim's slot kind ("human" | "npc"), or null if unknown.
 *   Derived per-machine (recomputed on clients); challenges/stats read it instead of re-scanning slots.
 * @property {string | null} victimAiName Victim's AI personality name (e.g. "aggressor"), or null
 *   for humans / unknown. Derived per-machine.
 * @property {number} impactSpeed Planar speed (m/s) of the crediting ram at contact; 0 for a
 *   self/environmental fall. Feeds the critical check and intensity-scaled VFX/stats.
 * @property {number} comboTier Attacker's combo streak tier at the kill (0–3).
 * @property {number} comboMultiplier Score multiplier implied by `comboTier`.
 * @property {boolean} isSuddenDeath Round was in Sudden Death when the KO landed.
 * @property {boolean} isFinalBlow This KO ended the round. Populated by the caller in a later
 *   step when a reactor consumes it; the factory always returns false.
 * @property {number} roundTimeMs Milliseconds elapsed since round start.
 * @property {{ base: number, critical: number, leader: number, highGround?: number, multiplier: number, total: number }} reward
 *   Reward breakdown. `total` (= round((base+critical+leader+highGround)*multiplier*directiveMul))
 *   is what Score adds; directiveMul is the Living Store directive boost (1 when inactive).
 * @property {string} verb Kill-feed verb (host-picked so every client renders the same word).
 * @property {number} [fallX] Victim X at the fall (decimeter precision) — diagnostics only.
 * @property {number} [fallZ] Victim Z at the fall (decimeter precision) — diagnostics only.
 * @property {"center_hole" | "corner_void" | "outer_edge"} [zone] Floor-exit bucket, independent
 *   of ram credit. Unattributed falls keep `cause: "self"` and still set `zone` (NPC-SELFKO-3).
 */

/**
 * Where the body left the floor. Independent of ram credit.
 * Unattributed falls keep `cause: "self"` and still use this bucket (NPC-SELFKO-3).
 *
 * @param {KOEventDeps} deps
 * @param {{ x: number, y?: number, z: number }} classifyPos
 * @returns {"center_hole" | "corner_void" | "outer_edge"}
 */
function classifyKoZone(deps, classifyPos) {
  const distOriginXZ = Math.hypot(classifyPos.x, classifyPos.z);
  const holeEnabled = deps.CONFIG.record?.centerHole?.enabled !== false;
  const inner = deps.CONFIG.record?.innerRadius;
  const isCenterHole = holeEnabled && Number.isFinite(inner) && distOriginXZ < inner + 2;
  if (isCenterHole) return "center_hole";
  if (deps.classifyKillZone?.({ x: classifyPos.x, y: classifyPos.y ?? 0, z: classifyPos.z }) === "corner_void") {
    return "corner_void";
  }
  return "outer_edge";
}

/**
 * Builds the KO Event for a cart that fell below the kill plane. Host-authoritative — call on
 * the machine that detects the fall. Pure aside from refreshing the attacker's combo-decay
 * timer (a side effect carried over from the old calculateFallScore; a later migration step
 * relocates it to the score reactor).
 *
 * @param {KOEventDeps} deps
 * @param {number} slotIndex Victim slot.
 * @param {{ x: number, y: number, z: number }} p Victim body translation at the fall (depth position).
 * @param {number} nowMs Date.now() / roundNowMs — for the hit window and round-time math.
 * @param {{ classifyPos?: { x: number, y: number, z: number }, creditTimeMs?: number, comboNowMs?: number }} [options]
 * @returns {KOEvent}
 */
export function buildKOEvent(deps, slotIndex, p, nowMs, options = {}) {
  const roundState = deps.getRoundState();
  const roundTimeMs = roundState.startedAtMs > 0 ? nowMs - roundState.startedAtMs : 0;
  const isSuddenDeath = Boolean(roundState.isSuddenDeath);
  const classifyPos = options.classifyPos || p;
  const creditTimeMs = options.creditTimeMs ?? nowMs;

  // * Leader scan is read-only and independent of attribution, so a self-fall by the current
  // * leader still reports victimWasLeader. Sole leader only — a tie means no leader, matching
  // * the old target-bonus rule (leaderScore starts at 0, so a leader needs a positive score).
  const scores = deps.getRoundScores();
  let leaderSlotIndex = -1;
  let leaderScore = 0;
  let leaderTied = false;
  for (let i = 0; i < 4; i += 1) {
    const s = Number(scores[i] || 0);
    if (s > leaderScore) {
      leaderScore = s;
      leaderSlotIndex = i;
      leaderTied = false;
    } else if (s === leaderScore && s > 0) {
      leaderTied = true;
    }
  }
  const victimWasLeader = !leaderTied && leaderSlotIndex >= 0 && slotIndex === leaderSlotIndex;

  // * Victim classification — read-only, computed for every fall (self or kill) so challenge/stats
  // * reactors read plain event fields instead of re-scanning slots/carts. Kind comes from the
  // * slot table; the AI personality (if any) from the cart.
  const allCarts = deps.getAllCarts();
  const netSlots = deps.getNetSlots?.() ?? [];
  const victimKind = netSlots[slotIndex]?.kind ?? null;
  const victimAiName = allCarts?.[slotIndex]?.aiPersonality?.name ?? null;

  const hit = deps.getLastHitBy().get(slotIndex);
  const hitWindowMs = deps.CONFIG.scoring?.hitWindowMs ?? 3000;

  // * No qualifying recent ram — self/environmental fall: no attribution, no points.
  // * Evaluates creditTimeMs (captured at platform rim entry) against hit.timestamp.
  // * Kill-zone uses classifyPos (rim entry) so a 30 m shaft drift cannot rebucket the fall.
  const zone = classifyKoZone(deps, classifyPos);

  if (!hit || (creditTimeMs - hit.timestamp > hitWindowMs)) {
    const verb = deps.hud?.pickSelfDeathVerb ? deps.hud.pickSelfDeathVerb() : SELF_DEATH_VERB_FALLBACK;
    return {
      victimSlotIndex: slotIndex,
      attackerSlotIndex: null,
      isKill: false,
      cause: "self",
      zone,
      wasCritical: false,
      victimWasLeader,
      victimKind,
      victimAiName,
      impactSpeed: 0,
      comboTier: 0,
      comboMultiplier: 1.0,
      isSuddenDeath,
      isFinalBlow: false,
      roundTimeMs,
      reward: { base: 0, critical: 0, leader: 0, multiplier: 1.0, total: 0 },
      verb,
      fallX: Math.round(p.x * 10) / 10,
      fallZ: Math.round(p.z * 10) / 10,
    };
  }

  const rewardBase = zone === "center_hole" || zone === "corner_void" ? 2 : 1;
  const rewardCritical = hit.wasCritical ? 1 : 0;
  const rewardLeader = victimWasLeader ? 1 : 0;
  // * Sundial high ground: the crediting ram was delivered from the podium.
  const rewardHighGround = hit.fromPodium ? 1 : 0;

  // * Combo multiplier comes from the attacker's current streak tier. CONFIG.combo.tiers is the
  // * single source of truth for tier → multiplier (tier 0 falls back to 1.0).
  const attackerCart = allCarts?.[hit.attackerSlotIndex];
  const comboTier = attackerCart?.comboTier || 0;
  const comboMultiplier = deps.CONFIG.combo?.tiers?.[comboTier]?.multiplier ?? 1.0;

  // * Refresh the attacker's combo-decay timer on a confirmed kill (side effect preserved from
  // * calculateFallScore; a later migration step moves this into the score reactor).
  if (attackerCart) {
    const decayMs = deps.CONFIG.combo?.decayMs ?? 5000;
    const comboNowMs = Number.isFinite(options.comboNowMs) ? options.comboNowMs : performance.now();
    attackerCart.comboExpiryMs = comboNowMs + decayMs;
    if (hit.attackerSlotIndex === deps.getLocalSlotIndex()) {
      deps.setLocalCombo?.(attackerCart.comboTier, attackerCart.comboExpiryMs);
    }
  }

  // * Living Store directive boost (e.g. Double Bag) — multiplies the whole reward on
  // * top of the combo multiplier. 1 when no directive is active or the dep is unwired.
  const directiveMultiplier = deps.getDirectiveKoRewardMultiplier?.() ?? 1;

  // * Match rules on top of the directive boost: MODE-01 Blue Light Special pays nothing for
  // * a ring-out because the zone is the only score.
  const rulesetMultiplier = deps.getRulesetKoRewardMultiplier?.() ?? 1;

  const rewardTotal = Math.round(
    (rewardBase + rewardCritical + rewardLeader + rewardHighGround)
      * comboMultiplier
      * directiveMultiplier
      * rulesetMultiplier,
  );
  const verb = deps.hud?.pickKillFeedVerb ? deps.hud.pickKillFeedVerb(hit) : "RAMMED";

  return {
    victimSlotIndex: slotIndex,
    attackerSlotIndex: hit.attackerSlotIndex,
    isKill: true,
    cause: zone,
    zone,
    wasCritical: Boolean(hit.wasCritical),
    victimWasLeader,
    victimKind,
    victimAiName,
    impactSpeed: hit.impactSpeed ?? 0,
    comboTier,
    comboMultiplier,
    isSuddenDeath,
    isFinalBlow: false,
    roundTimeMs,
    reward: {
      base: rewardBase,
      critical: rewardCritical,
      leader: rewardLeader,
      highGround: rewardHighGround,
      // * Effective multiplier (combo × directive) so the breakdown's parts always
      // * reproduce `total` — the HUD float's "N×" label shows the real factor.
      multiplier: comboMultiplier * directiveMultiplier,
      total: rewardTotal,
    },
    verb,
    fallX: Math.round(p.x * 10) / 10,
    fallZ: Math.round(p.z * 10) / 10,
  };
}

/**
 * Builds the presentation-only early confirmation for a cart that has crossed the
 * shared no-return rim. This intentionally does not call buildKOEvent: final KO
 * scoring refreshes combo expiry and must remain at the existing death threshold.
 *
 * @param {{ getLastHitBy: () => Map<number, { attackerSlotIndex: number, timestamp: number }>, CONFIG: any }} deps
 * @param {number} victimSlotIndex
 * @param {number} creditTimeMs
 * @returns {{ victimSlotIndex: number, attackerSlotIndex: number } | null}
 */
export function buildKOConfirmPreview(deps, victimSlotIndex, creditTimeMs) {
  const hit = deps.getLastHitBy().get(victimSlotIndex);
  const hitWindowMs = deps.CONFIG.scoring?.hitWindowMs ?? 3000;
  if (!hit || !Number.isInteger(hit.attackerSlotIndex) || creditTimeMs - hit.timestamp > hitWindowMs) {
    return null;
  }
  return { victimSlotIndex, attackerSlotIndex: hit.attackerSlotIndex };
}

/**
 * Reconstructs a KO Event on a non-host client from a wire fall record (the host snapshot's
 * falls[] tail). Non-hosts don't run buildKOEvent — they replay this so the *same* reactors
 * (kill feed, announcer, local kill-confirm, local challenges) fire identically to the host.
 *
 * Presentation context the host serializes into the falls[] JSON tail (cause, wasCritical,
 * victimWasLeader, reward) is consumed when present so non-host reactors (score float,
 * announcer callouts) match the host; older hosts omit it, so every field has a neutral
 * default. Scores still arrive via the round sync, not `reward.total`. Derived fields
 * (victim classification) are recomputed from this client's own slot/cart state.
 *
 * @param {{ slotId?: number, victimSlotIndex?: number, attackerSlot?: number | null, attackerSlotIndex?: number | null, verb?: string, comboTier?: number, comboMultiplier?: number, cause?: string, zone?: string, wasCritical?: boolean, victimWasLeader?: boolean, isFinalBlow?: boolean, isSuddenDeath?: boolean, reward?: { base: number, critical: number, leader: number, multiplier: number, total: number } }} msg
 * @param {{ getNetSlots?: () => Array<any>, getAllCarts?: () => Array<any> }} deps
 * @returns {KOEvent}
 */
export function rebuildKOEvent(msg, deps) {
  const victimSlotIndex = typeof msg.slotId === "number"
    ? msg.slotId
    : (typeof msg.victimSlotIndex === "number" ? msg.victimSlotIndex : 0);
  const attackerSlotIndex = msg.attackerSlot ?? msg.attackerSlotIndex ?? null;
  const isKill = attackerSlotIndex != null;
  const comboMultiplier = msg.comboMultiplier ?? 1.0;

  const netSlots = deps.getNetSlots?.() ?? [];
  const allCarts = deps.getAllCarts?.() ?? [];

  const wireCause = typeof msg.cause === "string" ? msg.cause : null;
  const cause = /** @type {KOEvent["cause"]} */ (
    wireCause ?? (isKill ? "outer_edge" : "self")
  );
  const wireZone = typeof msg.zone === "string" ? msg.zone : null;
  const zone = /** @type {NonNullable<KOEvent["zone"]>} */ (
    wireZone
    ?? (cause === "center_hole" || cause === "corner_void" || cause === "outer_edge"
      ? cause
      : "outer_edge")
  );
  const wireReward = msg.reward && typeof msg.reward.total === "number" ? msg.reward : null;

  return {
    victimSlotIndex,
    attackerSlotIndex,
    isKill,
    cause,
    zone,
    wasCritical: Boolean(msg.wasCritical),
    victimWasLeader: Boolean(msg.victimWasLeader),
    victimKind: netSlots[victimSlotIndex]?.kind ?? null,
    victimAiName: allCarts?.[victimSlotIndex]?.aiPersonality?.name ?? null,
    impactSpeed: 0,
    comboTier: msg.comboTier ?? 0,
    comboMultiplier,
    // * Host stamps isSuddenDeath on the falls[] tail (gameFlow queueHostFallEvent).
    // * Older hosts omit it — default false so reactors stay conservative.
    isSuddenDeath: typeof msg.isSuddenDeath === "boolean" ? msg.isSuddenDeath : false,
    isFinalBlow: Boolean(msg.isFinalBlow),
    roundTimeMs: 0,
    reward: wireReward ?? { base: 0, critical: 0, leader: 0, multiplier: comboMultiplier, total: 0 },
    verb: msg.verb || (isKill ? "RAMMED" : "FELL OFF"),
  };
}
