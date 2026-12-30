// gameLoop.js — requestAnimationFrame timing shell (fixed-timestep accumulator)

import { captureCartsPhysicsPrevPoses } from "./entities.js";
import { isShatterAnimating } from "./cartShatter.js";
import { sendErrorLogLimited } from "./utils/errorReporter.js";
import { recordDiagEvent } from "./utils/diagnostics.js";
import { getFocusSnapshot, longTasksForGap, readAndResetGapFocusLatch } from "./utils/longTaskProbe.js";
import { spansOverlapping } from "./utils/perfSpans.js";
import { resetAiStallWatchdog, tickAiStallWatchdog } from "./utils/aiStallWatchdog.js";
import { selectPendingForReconcileReplay } from "./utils/reconcileReplay.js";
import { headingYawFromQuat, wrapAngleRad } from "./simulation.js";
import { getRoundClockNowMs } from "./roundClock.js";
import { Quaternion } from "three";
// * FREEZE-TELEMETRY-1 counters live in analytics/matchFrameTelemetry.js (eager leaf) so
// * gameplayAnalytics never static-imports this file (CHUNK-MEMBER-1 L1 re-eager cut).
import { recordMatchFrameForTelemetry } from "./analytics/matchFrameTelemetry.js";
import { getDesktopBridge, isDesktopRuntime } from "./utils/desktopBridge.js";
import { createFrameLimiter } from "./utils/frameLimit.js";

export { updateVisualsAndEffects, armRoundStartRenderProbe, prepareLocalCartDisplayPose } from "./frameVisuals.js";

/** @type {any[] | null} */
let _npcCache = null;
/**
 * Integer fingerprint of slot kinds — avoids per-frame `map`+`join` string allocs.
 * Layout: high 16 bits = slots.length; low bits = 2 bits/slot (0 empty, 1 human, 2 npc, 3 other).
 * @type {number | null}
 */
let _npcCacheKey = null;
/** @type {number} */
let lastReconciledSnapSeq = -1;
/** Rate limiter for perf/longframe diag events (ms timestamp of last record). */
let _lastLongFrameLogMs = 0;

// * ---- Reconcile visual-offset capture (run-4 "laggy-rubberbandy" fix) ----
// * Reconciliation hard-snaps the local Rapier body to host truth and replays unacked
// * inputs — correct for physics, but the mesh rendered straight off the body jerked on
// * EVERY snapshot (up to 40Hz) whenever prediction diverged at all. Instead of snapping
// * the visual too, the pre-correction ↔ post-correction pose delta accumulates into
// * cart._reconcileVisOffset, which frameVisuals applies to the mesh and decays to zero
// * at CONFIG.net.prediction.reconcilePosRate/reconcileRotRate. Physics stays
// * authoritative; only correction error eases. Both interpolation endpoints move
// * into the corrected frame so the normal fixed-step interpolation stays continuous.
const _reconPre = { x: 0, y: 0, z: 0, yaw: 0 };
const _reconPreRotation = new Quaternion();
const _reconRotationDelta = new Quaternion();
const _reconPreviousRotation = new Quaternion();


function resetVisualCorrection(off) {
  off.x = 0; off.y = 0; off.z = 0; off.yaw = 0;
  off.catchupLeft = 0;
  off.hostX = null;
}

function clearReconcileVisOffset(cart) {
  const off = cart?._reconcileVisOffset;
  if (off) resetVisualCorrection(off);
  // * NH-SMOOTH v3: force display pose re-seed from the next body pose (respawn / death).
  if (cart) cart._displayReady = false;
}

/** Keep physics-alpha mesh interp from stretching across a reconcile hard-snap. */
function snapPhysicsPrevToBody(cart) {
  if (!cart?.body) return;
  captureCartsPhysicsPrevPoses([cart]);
}

function captureReconcilePrePose(cart) {
  const t = cart?.body?.translation?.();
  const r = cart?.body?.rotation?.();
  if (!t || !r) return false;
  _reconPre.x = t.x; _reconPre.y = t.y; _reconPre.z = t.z;
  _reconPre.yaw = headingYawFromQuat(r);
  _reconPreRotation.set(r.x, r.y, r.z, r.w);
  return true;
}

// Move both ends of physics interpolation into the corrected coordinate frame.
// The visual correction cancels this move. Resetting prev to current instead
// advances the rendered cart by a partial physics tick on every host snapshot.
function rebasePhysicsPrevAfterReconcile(cart) {
  if (!cart?.body || !cart.prevPosition || !cart.prevRotation) return;
  const p = cart.body.translation();
  const q = cart.body.rotation();
  cart.prevPosition.x += p.x - _reconPre.x;
  cart.prevPosition.y += p.y - _reconPre.y;
  cart.prevPosition.z += p.z - _reconPre.z;
  _reconRotationDelta.set(q.x, q.y, q.z, q.w)
    .multiply(_reconPreRotation.invert());
  const prev = cart.prevRotation;
  _reconPreviousRotation.set(prev.x, prev.y, prev.z, prev.w)
    .premultiply(_reconRotationDelta);
  prev.x = _reconPreviousRotation.x;
  prev.y = _reconPreviousRotation.y;
  prev.z = _reconPreviousRotation.z;
  prev.w = _reconPreviousRotation.w;
}

/** Folds the post-correction pose delta into the cart's visual offset (see block comment). */
function accumulateReconcileVisOffset(cart, pcfg, noteReconcileError, traceContext = null, host = null, replaySec = 0, stride = 0) {
  const t = cart?.body?.translation?.();
  const r = cart?.body?.rotation?.();
  if (!t || !r || !pcfg) return;
  const dx = _reconPre.x - t.x;
  const dy = _reconPre.y - t.y;
  const dz = _reconPre.z - t.z;
  const errM = Math.hypot(dx, dy, dz);
  const maxM = pcfg.maxCorrectionM ?? 4.0;
  // * Only ?diag sessions allocate trace context. Keep the last large corrections
  // * in F8 so a 20m jump can be attributed to pre-snapshot drift or replay.
  let trace = null;
  if (traceContext && errM >= 1) {
    const host = traceContext.hostPos;
    const postVelocity = cart.body.linvel?.() ?? null;
    trace = {
      ...traceContext,
      prePos: [_reconPre.x, _reconPre.y, _reconPre.z],
      postPos: [t.x, t.y, t.z],
      preToHostM: Math.hypot(_reconPre.x - host[0], _reconPre.y - host[1], _reconPre.z - host[2]),
      postToHostM: Math.hypot(t.x - host[0], t.y - host[1], t.z - host[2]),
      yawCorrectionRad: wrapAngleRad(_reconPre.yaw - headingYawFromQuat(r)),
      postVelocity: postVelocity ? [postVelocity.x, postVelocity.y, postVelocity.z] : null,
      postRamSteps: cart.pendingRam?.remainingSteps ?? 0,
    };
  }
  const off = cart._reconcileVisOffset || (cart._reconcileVisOffset = { x: 0, y: 0, z: 0, yaw: 0 });
  if (errM >= maxM) {
    // The host may have already moved the cart before replay starts. Count
    // only travel along the correction, so a fast sideways cart can't hide a
    // desync. It must explain at least half the distance and leave less than
    // one snap's worth of unexplained error.
    const travelX = (host?.lv?.[0] ?? 0) * replaySec;
    const travelZ = (host?.lv?.[2] ?? 0) * replaySec;
    const along = -(dx * travelX + dz * travelZ) / errM;
    const launch = Number.isFinite(along) && along >= errM * 0.5 && errM - along < maxM;
    // A burst of queued snapshots can move a cart down a ramp and slow it
    // before the guest renders again. Use the two confirmed host positions
    // only for a bounded correction aligned with current motion. Input
    // acknowledgements can advance during the same burst.
    let burst = false;
    if (!launch && stride > 1 && along > 0 && along >= Math.hypot(travelX, travelZ) * 0.5 &&
        errM <= 2 * maxM && Number.isFinite(off.hostX)) {
      const advance = -(dx * (host.p[0] - off.hostX) + dz * (host.p[2] - off.hostZ)) / errM;
      burst = advance >= errM * 0.5 && Math.abs(errM - advance) < maxM;
      if (trace) trace.hostAdvanceM = advance;
    }
    // A single fresh snapshot can correct two individually small errors
    // in opposite directions. Replay may turn the cart, so host velocity
    // alone cannot explain the combined displacement. Keep both legs
    // below the ordinary reset limit and never bridge a gap or a new epoch.
    const replay = !launch && !burst && stride === 1 && replaySec > 0 && host?.p &&
      Math.hypot(_reconPre.x - host.p[0], _reconPre.y - host.p[1], _reconPre.z - host.p[2]) < maxM &&
      Math.hypot(t.x - host.p[0], t.y - host.p[1], t.z - host.p[2]) < maxM;
    if (!launch && !burst && !replay) {
      resetVisualCorrection(off);
      noteReconcileError?.(errM, true, trace);
      return;
    }
    off.catchupLeft = launch ? Math.min(0.15, replaySec) : 0.15;
    off.catchupLimit = errM + maxM;
    if (trace) {
      const key = launch ? "launchCatchupMs" : burst ? "burstCatchupMs" : "replayCatchupMs";
      trace[key] = Math.round(off.catchupLeft * 1000);
    }
  }
  // Decoded snapshots are pooled, so retain only the needed scalars.
  off.hostX = replaySec > 0 ? host.p[0] : null;
  off.hostZ = host?.p[2];
  // Preserve continuity across the complete correction. A per-snapshot add cap
  // exposes the rest as an immediate jump, even for an ordinary sub-metre error.
  off.x += dx;
  off.y += dy;
  off.z += dz;
  const debt = Math.hypot(off.x, off.y, off.z);
  // Further snapshots during the same catch-up must not snap back to the
  // normal clamp. Still bound any new error they can introduce.
  const limit = off.catchupLeft ? off.catchupLimit : maxM;
  if (debt > limit && debt > 1e-8) {
    const s = limit / debt;
    off.x *= s;
    off.y *= s;
    off.z *= s;
  }
  off.yaw = wrapAngleRad(off.yaw + wrapAngleRad(_reconPre.yaw - headingYawFromQuat(r)));
  noteReconcileError?.(errM, errM >= maxM, trace);
}

/**
 * Resets the client reconciliation sequence gate.
 * Must run on host migration and rematch so a new hostSeq (or continued play after
 * a long round) cannot leave `seq > lastReconciledSnapSeq` permanently false.
 */
export function resetReconciliationState() {
  lastReconciledSnapSeq = -1;
}

/** Clears cached NPC cart refs after session teardown (bodies are removed from Rapier). */
export function clearNpcCartCache() {
  _npcCache = null;
  _npcCacheKey = null;
  resetAiStallWatchdog();
  resetReconciliationState();
}

/**
 * Packs slot kinds into one integer for NPC-list cache identity (no string/array alloc).
 * @param {Array<{ kind?: string } | null | undefined>} slots
 * @returns {number}
 */
function slotKindsCacheKey(slots) {
  // * 2 bits per slot covers empty/human/npc/other for MAX_CARTS=4 (8 bits) + length in high half.
  let kinds = 0;
  const n = slots.length;
  for (let i = 0; i < n; i += 1) {
    const k = slots[i]?.kind;
    const code = k === "human" ? 1 : k === "npc" ? 2 : k ? 3 : 0;
    kinds |= code << (i * 2);
  }
  return (n << 16) | kinds;
}

/**
 * Returns NPC carts for the current slot layout, reusing a cache when slot kinds are unchanged.
 *
 * @param {Array<any>} allCarts
 * @param {Array<{ kind?: string }>} slots
 * @returns {any[]}
 */
function resolveNpcCarts(allCarts, slots) {
  if (!Array.isArray(allCarts) || !Array.isArray(slots)) {
    _npcCache = null;
    _npcCacheKey = null;
    return [];
  }

  const key = slotKindsCacheKey(slots);
  if (key === _npcCacheKey && _npcCache) {
    // * Quit-to-menu destroys carts but slot kinds stay the same — drop stale body refs.
    const stillValid = _npcCache.every((c) => c && allCarts.includes(c));
    if (stillValid) return _npcCache;
  }

  _npcCache = allCarts.filter((c, idx) => c && slots[idx]?.kind === "npc");
  _npcCacheKey = key;
  return _npcCache;
}

/** @typedef {{ lastT: number, accumulator: number, simFrameIndex: number }} GameLoopState */

/** @typedef {{ now: number, dt: number, rawDt?: number, loopState: GameLoopState, physicsAlpha?: number | null }} FrameContext */

/** Dev-only: last time we logged a substep-cap warning (ms). */
let _lastSubstepCapWarnMs = 0;
const SUBSTEP_CAP_WARN_INTERVAL_MS = 4000;

/**
 * After the fixed-step while-loop: clamp spiral-of-death debt and (in DEV)
 * rate-limit the "substep cap hit" console warning so eruda isn't flooded when
 * Low-tier maxSubsteps=2 and the device is chronically under 60fps.
 *
 * When the cap is hit with ≥1 full step still queued, drop whole leftover steps
 * and keep only the fractional remainder for visual interpolation — otherwise
 * every subsequent frame re-hits the cap with ~17ms "unprocessed" forever.
 *
 * @param {GameLoopState} loopState
 * @param {number} substeps
 * @param {{ fixedTimeStep: number, maxSubsteps: number }} config
 */
function settlePhysicsDebt(loopState, substeps, config) {
  const dt = config.fixedTimeStep;
  const maxDebt = dt * config.maxSubsteps;

  if (substeps >= config.maxSubsteps && loopState.accumulator >= dt) {
    if (import.meta.env.DEV) {
      const now = performance.now();
      if (now - _lastSubstepCapWarnMs >= SUBSTEP_CAP_WARN_INTERVAL_MS) {
        _lastSubstepCapWarnMs = now;
        console.warn(
          `[gameLoop] Physics substep cap hit with remaining debt: ${substeps} substeps, ` +
            `${(loopState.accumulator * 1000).toFixed(1)}ms unprocessed ` +
            `(rate-limited; device behind fixed step — debt fractionalized)`,
        );
      }
    }
    // * Keep fraction only — stops permanent catch-up thrash at the cap.
    loopState.accumulator = loopState.accumulator % dt;
    return;
  }

  if (loopState.accumulator > maxDebt) {
    loopState.accumulator = maxDebt;
  }
}

/**
 * @typedef {any} SlowMoDeps
 * @property {() => boolean} isHost
 * @property {() => boolean} isSlowMoActive
 * @property {() => number} getSlowMoStartMs
 * @property {(active: boolean) => void} setSlowMoActive
 * @property {number} SLOW_MO_TIME_SCALE
 * @property {number} SLOW_MO_DURATION_MS
 */

/**
 * Applies host slow-mo scaling to frame delta time at round end.
 * Used before ambient visuals and again reflected in physics-phase reconciliation dt.
 *
 * @param {SlowMoDeps} deps
 * @param {number} dt Raw frame delta (seconds).
 * @returns {number} Slow-mo-adjusted dt.
 */
export function applySlowMoToDt(deps, dt) {
  let adjusted = dt;
  if (deps.isSlowMoActive()) {
    adjusted *= deps.SLOW_MO_TIME_SCALE;
    if (performance.now() - deps.getSlowMoStartMs() > deps.SLOW_MO_DURATION_MS) {
      deps.setSlowMoActive(false);
    }
  }
  return adjusted;
}

/**
 * @typedef {any} PhysicsStepDeps
 * @property {any} CONFIG
 * @property {any} world Rapier world.
 * @property {any} eventQueue Rapier event queue.
 * @property {() => Array<any>} getAllCartsRef Host physics cart array.
 * @property {() => Array<any>} getAllCarts All slot carts (fallback path).
 * @property {() => any | null} getLocalCart
 * @property {() => Array<any>} getNetSlots
 * @property {() => number} getLocalSlotIndex
 * @property {() => boolean} isHost
 * @property {() => boolean} shouldUseClientPrediction
 * @property {() => { phase: string }} getRoundState
 * @property {() => boolean} getSkipNextPhysicsStep
 * @property {(skip: boolean) => void} setSkipNextPhysicsStep
 * @property {() => any} getRemoteInputsByConnId
 * @property {() => number} getHostMigrationFreezeUntilMs
 * @property {(localSlotIndex: number) => void} updateRemoteCartNetTargets
 * @property {(localSlotIndex: number, snapshot: any) => void} syncRemoteCartBodiesForPrediction
 * @property {(slotIndex: number) => any | null} sampleAuthoritativeCartState
 * @property {() => void} [pauseSpillsForReplay]
 * @property {() => void} [resumeSpillsAfterReplay]
 * @property {(isHost: boolean) => any} getSimulationCallbacks
 * @property {(args: any) => void} runFixedPhysicsStep
 * @property {() => Array<any>} [getPendingInputs]
 * @property {(ackSeq: number, options?: { recordAck?: boolean }) => void} [prunePendingInputs]
 * @property {() => any | null} [getLatestSnap]
 * @property {(cart: any, snap: any) => void} [applySnapshotToCartBody]
 * @property {(cart: any) => void} [doRespawn]
 * @property {(cart: any) => void} [stopChargeSfxForCart] Stop chargeUp loop (reconcile release/cancel).
 * @property {(nowMs?: number) => boolean} [drainBufferedLocalHop] Fire a buffered local hop on the first eligible grounded tick.
 * @property {any} netcode Netcode module.
 */

/**
 * Fixed-timestep physics phase: host authority, client prediction, or net fallback.
 * Mutates `loopState.accumulator`; returns interpolation alpha and substep count.
 *
 * @param {GameLoopState} loopState
 * @param {PhysicsStepDeps} deps
 * @param {{ now: number, dt: number }} context Slow-mo-adjusted frame dt for reconciliation.
 * @returns {{ substeps: number, alpha: number | null, dt: number }}
 */
export function runPhysicsStep(loopState, deps, context) {
  const { dt } = context;
  const netSlotsForFrame = deps.getNetSlots();
  const localSlotIndexThisFrame = deps.getLocalSlotIndex();
  const localCart = deps.getLocalCart();
  const perfTimeOrigin = typeof performance !== "undefined" && typeof performance.timeOrigin === "number"
    ? performance.timeOrigin
    : 0;

  let substeps = 0;
  let alpha = null;

  if (deps.isHost()) {
    // A promoted host no longer follows guest snapshots, even during hit stop.
    if (localCart?._reconcileVisOffset) resetVisualCorrection(localCart._reconcileVisOffset);
    // * Step physics during lobby/countdown so carts settle under gravity at spawn
    // * (prevents host cart appearing visually frozen after color pick). Driving
    // * input and NPC AI are gated on phase==="running" inside runFixedPhysicsStep.
    if (deps.getRoundState().phase !== "podium") {
      const allCarts = deps.getAllCartsRef();
      if (Array.isArray(allCarts)) {
        const npcCartsForFrame = resolveNpcCarts(allCarts, netSlotsForFrame);

        let stepNow = performance.now();
        while (loopState.accumulator >= deps.CONFIG.fixedTimeStep && substeps < deps.CONFIG.maxSubsteps) {
          if (deps.getSkipNextPhysicsStep()) {
            deps.setSkipNextPhysicsStep(false);
            loopState.accumulator -= deps.CONFIG.fixedTimeStep;
            substeps += 1;
            stepNow += deps.CONFIG.fixedTimeStep * 1000;
            continue;
          }

          captureCartsPhysicsPrevPoses(allCarts);
          if (deps.getRoundState().phase === "running") {
            deps.drainBufferedLocalHop?.(stepNow);
          }
          deps.runFixedPhysicsStep({
            world: deps.world,
            eventQueue: deps.eventQueue,
            allCarts,
            localCart,
            remoteInputs: deps.getRemoteInputsByConnId(),
            npcs: npcCartsForFrame,
            dt: deps.CONFIG.fixedTimeStep,
            now: stepNow,
            roundNowMs: perfTimeOrigin + stepNow,
            isHost: deps.isHost(),
            callbacks: deps.getSimulationCallbacks(true),
          });
          loopState.accumulator -= deps.CONFIG.fixedTimeStep;
          substeps += 1;
          stepNow += deps.CONFIG.fixedTimeStep * 1000;
        }
        settlePhysicsDebt(loopState, substeps, deps.CONFIG);
        alpha = loopState.accumulator / deps.CONFIG.fixedTimeStep;

        // * Dev-only AI stall watchdog (host-gated by this branch). One guarded call per frame;
        // * the property read is the only cost when ?diag is absent. Only assess a live round so
        // * carts settling at spawn during countdown don't read as stalls.
        if (
          typeof window !== "undefined" &&
          /** @type {any} */ (window).__ccDiagActive &&
          deps.getRoundState().phase === "running"
        ) {
          tickAiStallWatchdog(npcCartsForFrame, stepNow);
        }
      } else {
        loopState.accumulator = 0;
      }
    } else {
      loopState.accumulator = 0;
    }
  } else if (deps.shouldUseClientPrediction()) {
    // * Multiplayer client: prediction + reconciliation (solo never enters this branch).
    const localSlotIndex = localSlotIndexThisFrame;

    // * Same clock domain as netcode getMonotonicNow / getRoundClockNowMs (timeOrigin ?? 0).
    // * Raw performance.timeOrigin can be undefined in incomplete test DOMs → NaN compares.
    if (getRoundClockNowMs() < deps.getHostMigrationFreezeUntilMs()) {
      // * Hold positions until a new host's snapshots arrive after migration.
      // * Drain accumulator debt so the freeze window does not pile up ~300ms of
      // * catch-up substeps (and "Physics substep cap hit" warnings) when it ends.
      // * Do NOT touch lastT — the outer rAF loop owns frame timing.
      loopState.accumulator = 0;
    } else {
      // 1. Interpolate remote players from the host snapshot buffer (not the local cart).
      deps.updateRemoteCartNetTargets(localSlotIndex);
      // 2. Continue the coherent physics world from the last host-tick replay.
      // Moving remote bodies back to delayed render targets here repeats contacts
      // against the local cart's newer pose and can inject large solver velocities.

      // * Hold live prediction when the host is silent or we are in a true death path.
      // * Run-7 efdca62 retest: multi-second host freezes left Intel driving a ghost
      // * arena (hit feedback then reverse; death shatter at the predicted "still here"
      // * pose). Silence threshold = prediction.holdAfterSnapGapMs (default 150).
      const predCfg = deps.CONFIG.net?.prediction;
      const holdGapMs = predCfg?.holdAfterSnapGapMs ?? 150;
      const silenceMs = typeof deps.netcode?.getSnapshotSilenceMs === "function"
        ? deps.netcode.getSnapshotSilenceMs()
        : 0;
      // * Wire `s` is hasSpilled — also set by tip-over / big-ram grocery spill WITHOUT a
      // * KO (simulation.js). Cap-84 (NH-SMOOTH v3): s:true, localDeaths 0, pending 0,
      // * can't drive / stuck circling — holdPrediction keyed off s froze input forever.
      // * True death = shatter anim or respawn timer, NOT s alone.
      const hostSaysDead = Boolean(localCart?._shatterState)
        || (localCart != null && localCart.respawnAtMs != null);
      const holdPrediction = hostSaysDead || (holdGapMs > 0 && silenceMs > holdGapMs);

      // 3. Prediction: step Rapier locally with the player's input (instant feel).
      if (deps.getRoundState().phase === "running" && !holdPrediction) {
        const allCarts = deps.getAllCartsRef();
        if (Array.isArray(allCarts)) {
          let stepNow = performance.now();
          while (loopState.accumulator >= deps.CONFIG.fixedTimeStep && substeps < deps.CONFIG.maxSubsteps) {
            captureCartsPhysicsPrevPoses(allCarts);
            deps.drainBufferedLocalHop?.(stepNow);
            const currentInput = deps.netcode.sampleLocalInputForTick();
            deps.runFixedPhysicsStep({
              world: deps.world,
              eventQueue: deps.eventQueue,
              allCarts,
              localCart,
              remoteInputs: null,
              npcs: [],
              dt: deps.CONFIG.fixedTimeStep,
              now: stepNow,
              roundNowMs: perfTimeOrigin + stepNow,
              isHost: false,
              callbacks: deps.getSimulationCallbacks(false),
              localInputOverride: currentInput,
            });
            loopState.accumulator -= deps.CONFIG.fixedTimeStep;
            substeps += 1;
            stepNow += deps.CONFIG.fixedTimeStep * 1000;
          }
          settlePhysicsDebt(loopState, substeps, deps.CONFIG);
          alpha = loopState.accumulator / deps.CONFIG.fixedTimeStep;
        } else {
          loopState.accumulator = 0;
        }
      } else {
        // * Drain debt so a long hold does not burst-catch-up when snaps resume.
        // * Do NOT sample/send axes while held (silence or dead): filling pending during
        // * a multi-second host freeze then replaying them after skip-snap caused
        // * post-respawn / post-stall "phantom throttle" on Intel (run-7 retest).
        loopState.accumulator = 0;
      }

      // 4. Reconciliation: client-side rewind and replay prediction.
      const latestSnap = deps.getLatestSnap ? deps.getLatestSnap() : null;
      if (latestSnap && latestSnap.seq > lastReconciledSnapSeq) {
        const snapshotStride = lastReconciledSnapSeq < 0 ? 0 : latestSnap.seq - lastReconciledSnapSeq;
        lastReconciledSnapSeq = latestSnap.seq;
        const cartSnap = (latestSnap.carts && localSlotIndex >= 0) ? latestSnap.carts[localSlotIndex] : null;
        // * Null-guard: cold join / teardown can leave slot index set while getLocalCart()
        // * is still null — bare localCart._shatterState throws (cart-access invariant).
        if (localCart && cartSnap && Array.isArray(cartSnap.p) && cartSnap.p.length === 3) {
          // Multiple host updates can arrive before this frame. Use the largest individual
          // gap since the last usable pose, even if the most recent pair was 25 ms apart.
          const arrivalGapMs = deps.netcode?.consumeSnapshotArrivalGapMs?.()
            ?? deps.netcode?.getLastSnapshotArrivalGapMs?.() ?? 0;
          // * True KO/respawn path (not tip-spill). Wire s=hasSpilled is shared with grocery
          // * spill — only treat as death when shatter/respawn timer says so (cap-84).
          const localTrulyDead = Boolean(localCart._shatterState)
            || localCart.respawnAtMs != null;
          if (localCart._shatterState && deps.doRespawn) {
            // * Mirror the remote-cart rule (netcode.js applyCartState): the shatter's
            // * own lifetime decides when the VFX ends, not the next snapshot. The host
            // * still reports s:true (dead) on the reconcile right after the fall event
            // * fires — respawning here killed the local player's death shatter one
            // * frame after it spawned (07-17 playtest: "non host deaths have no
            // * shatter effect"). Hold until the host reports alive AND the animation
            // * has run out.
            if (!cartSnap.s && !isShatterAnimating(localCart, performance.now())) {
              deps.doRespawn(localCart);
              deps.applySnapshotToCartBody(localCart, cartSnap);
              clearReconcileVisOffset(localCart); // Respawn teleports clean — no eased correction
              snapPhysicsPrevToBody(localCart);
              deps.prunePendingInputs(99999999, { recordAck: false }); // Clear all inputs on respawn
            } else {
              // * Keep death pose glued to host while shatter plays (prediction is held).
              // * Drop ALL pending — pre-death throttle must not survive into respawn replay.
              deps.prunePendingInputs(99999999, { recordAck: false });
              if (cartSnap.s === true) {
                deps.applySnapshotToCartBody(localCart, cartSnap);
                clearReconcileVisOffset(localCart);
                snapPhysicsPrevToBody(localCart);
              }
            }
          } else if (cartSnap.s === true && localTrulyDead) {
            // * Host says spilled AND we are on a real death path: hard-snap body so the
            // * fall shatter (or residual mesh) is at host death pose, not a predicted
            // * drive-through. Clear pending so respawn does not inherit ghost throttle.
            // * Tip-over grocery spill alone (s:true, no shatter/respawn) must NOT enter
            // * here — that froze non-host drive (cap-84).
            deps.prunePendingInputs(99999999, { recordAck: false });
            deps.applySnapshotToCartBody(localCart, cartSnap);
            clearReconcileVisOffset(localCart);
            snapPhysicsPrevToBody(localCart);
          } else {
            const ackSeq = cartSnap.ackSeq || 0;
            deps.prunePendingInputs(ackSeq);

            // * Host revived us without a local shatter path (missed fall tail): force
            // * the same cleanup as shatter-complete respawn. Only when we were on a
            // * death path — tip-spill hasSpilled must not call doRespawn every snap.
            if (localCart.hasSpilled && localTrulyDead && deps.doRespawn) {
              deps.doRespawn(localCart);
              deps.applySnapshotToCartBody(localCart, cartSnap);
              clearReconcileVisOffset(localCart);
              snapPhysicsPrevToBody(localCart);
              deps.prunePendingInputs(99999999, { recordAck: false });
            } else {

            // * Remember the predicted pose so the visual can ease across the correction
            // * instead of jerking with the body snap below (run-4 rubberbanding).
            const havePrePose = captureReconcilePrePose(localCart);
            const diagReconcile = typeof window !== "undefined" && window.__ccDiagActive;
            const preVelocity = diagReconcile && localCart.body?.linvel
              ? localCart.body.linvel()
              : null;
            const preRamSteps = diagReconcile ? (localCart.pendingRam?.remainingSteps ?? 0) : 0;

            // Hard-snap local cart body to host authoritative state
            deps.applySnapshotToCartBody(localCart, cartSnap);

            // Replay a continuous oldest-first slice without deleting newer unacked input.
            // The fixed budget protects Intel clients; retained history prevents high RTT
            // from turning budget pressure into permanent prediction holes.
            const pendingInputs = deps.getPendingInputs ? deps.getPendingInputs() : [];
            const replayMax = predCfg?.reconcileReplayMaxSteps ?? 8;
            const replaySelection = selectPendingForReconcileReplay(pendingInputs, replayMax);
            const replayInputs = replaySelection.inputs;
            if (replaySelection.deferredCount > 0) {
              deps.netcode?.noteReconcileReplayDeferred?.(replaySelection.deferredCount);
            }
            // * Skip-replay only after multi-tick host silence (≥500ms). Cap-13 combat
            // * (errMax 5.3m, 4 skips, 3 historical drops): skip-on-any-budget-pressure
            // * hard-snapped the body and zeroed vis offset — "hit then reverse hard".
            // * The selected oldest-N remains continuous from host truth. Skip only when
            // * the snap itself crossed a long gap (stale hold-era pending / desync).
            const skipReplayGapMs = predCfg?.skipReplayAfterSnapGapMs ?? 500;
            const skipReplay = skipReplayGapMs > 0 && arrivalGapMs >= skipReplayGapMs;
            const traceContext = diagReconcile ? {
              snapSeq: latestSnap.seq,
              ackSeq,
              hostPos: [...cartSnap.p],
              hostVelocity: Array.isArray(cartSnap.lv) ? [...cartSnap.lv] : null,
              preVelocity: preVelocity ? [preVelocity.x, preVelocity.y, preVelocity.z] : null,
              preRamSteps,
              pendingCount: pendingInputs.length,
              oldestPendingSeq: pendingInputs[0]?.seq ?? null,
              newestPendingSeq: pendingInputs.at(-1)?.seq ?? null,
              replayedInputs: skipReplay ? 0 : replayInputs.length,
              deferredInputs: replaySelection.deferredCount,
              replayMs: 0,
              snapshotGapMs: arrivalGapMs,
              snapshotStride,
              frameDtMs: Math.round(dt * 1000),
              substeps,
              skipReplay,
            } : null;
            if (skipReplay) {
              deps.netcode?.noteReconcileReplaySkip?.();
              // * Drop the untrusted pending stream — leaving it caused post-stall
              // * "phantom movement" when the next healthy snap replayed silence-era
              // * throttle (Intel retest after 4a9f7f8).
              deps.prunePendingInputs(99999999, { recordAck: false });
              // * Record pre→host error for F8 probes, then clear visual offset so a
              // * multi-meter post-stall correction does not ease-slide across the arena.
              if (havePrePose) {
                accumulateReconcileVisOffset(
                  localCart,
                  predCfg,
                  deps.netcode?.noteReconcileError,
                  traceContext,
                );
              }
              clearReconcileVisOffset(localCart);
              snapPhysicsPrevToBody(localCart);
            } else {
              const allCarts = deps.getAllCartsRef();
              // Local and remote collision bodies must start replay at the same
              // host tick. Render targets are intentionally older and stay separate.
              deps.syncRemoteCartBodiesForPrediction(localSlotIndex, latestSnap);
              const liveSim = deps.getSimulationCallbacks(false);
              const replayCallbacks = {
                ...liveSim,
                // * Suppress combo tier + ChallengeTracker side effects — live prediction
                // * already counted them; replaying unacked inputs must not inflate combo_t2
                // * / spill challenge progress on every reconcile.
                isReconcileReplay: true,
                onRamContact: null,
                onSoftContact: null,
                onLocalHit: null,
                onEnvironmentImpact: null,
                // * Re-arm charge silently during replay (no stacked chargeUp loops).
                triggerRamBoost: (cart, nowMs) => {
                  liveSim.triggerRamBoost?.(cart, nowMs, { silent: true });
                },
                // * Must still stop chargeUp loops. Nulling these left isChargingBoost=false
                // * after replay release/cancel while chargeUp SFX kept looping (NH-BOOST).
                onBoostRelease: (cart) => { deps.stopChargeSfxForCart?.(cart); },
                onBoostCancel: (cart) => { deps.stopChargeSfxForCart?.(cart); },
                onSpill: null,
                onHopLand: null,
                triggerHopRef: (cart) => {
                  if (!cart?.body) return;
                  // * Replay hops bypass the wall-clock cooldown: each press produces exactly
                  // * one hop:true input frame (one-shot consume in sampleLocalInputForTick),
                  // * and every reconcile pass rewinds to pre-hop host state first — the
                  // * impulse must re-apply or the predicted hop dies on the next snapshot.
                  // * lastHopAtMs is NOT restamped (it belongs to the live press-time cooldown).
                  // * Prediction-only hop: impulse + landing-edge flags, no SFX/VFX
                  // * (onHopLand is null in this replay callback set).
                  cart.hopAwaitingLand = true;
                  cart.hopAirborne = false;
                  cart.body.applyImpulse({ x: 0, y: deps.CONFIG.cart.hop.impulse, z: 0 }, true);
                },
              };

              // F8 measures completed replay batches, including spill isolation.
              const replayStart = traceContext && replayInputs.length ? performance.now() : null;
              try {
                if (replayInputs.length) deps.pauseSpillsForReplay?.();
                for (let i = 0; i < replayInputs.length; i++) {
                  const input = replayInputs[i];
                  deps.runFixedPhysicsStep({
                    world: deps.world,
                    eventQueue: deps.eventQueue,
                    allCarts,
                    localCart,
                    remoteInputs: null,
                    npcs: [],
                    dt: deps.CONFIG.fixedTimeStep,
                    now: input.tClient,
                    roundNowMs: perfTimeOrigin + input.tClient,
                    isHost: false,
                    callbacks: replayCallbacks,
                    localInputOverride: input.input,
                  });
                }
              } finally {
                if (replayInputs.length) deps.resumeSpillsAfterReplay?.();
              }
              if (replayStart !== null) {
                traceContext.replayMs = Math.round((performance.now() - replayStart) * 1000) / 1000;
                deps.netcode?.noteReconcileReplayTiming?.(traceContext);
              }

              // * Post-replay: fold the correction delta into the eased visual offset.
              if (havePrePose) {
                accumulateReconcileVisOffset(
                  localCart,
                  predCfg,
                  deps.netcode?.noteReconcileError,
                  traceContext,
                  cartSnap,
                  !holdPrediction && arrivalGapMs < holdGapMs && deps.getRoundState().phase === "running"
                    ? replayInputs.length * deps.CONFIG.fixedTimeStep : 0,
                  snapshotStride,
                );
              }
              if (havePrePose) rebasePhysicsPrevAfterReconcile(localCart);
              else snapPhysicsPrevToBody(localCart);
            }
            } // hasSpilled forced-respawn else
          } // cartSnap.s alive branch
        }
      }
    }
  } else {
    // Non-host without prediction (defensive fallback): interpolate all carts from buffer.
    if (getRoundClockNowMs() < deps.getHostMigrationFreezeUntilMs()) {
      // hold (same round-clock domain as netcode freeze deadline)
      loopState.accumulator = 0;
    } else {
      const localSlotIndex = localSlotIndexThisFrame;
      deps.updateRemoteCartNetTargets(-1);
      const localSnap = deps.sampleAuthoritativeCartState(localSlotIndex);
      const fallbackCart = localSlotIndex >= 0 ? deps.getAllCarts()[localSlotIndex] : null;
      // * Cart may exist without a live Rapier body mid-teardown / pre-bootstrap.
      if (fallbackCart?.body && localSnap) {
        const { p, q, lv, av } = localSnap;
        // * Finite-guarded like every snapshot body write (netcode.isFiniteVec3/Quat) —
        // * one NaN component would poison the Rapier body permanently.
        if (deps.netcode?.isFiniteVec3(p)) {
          fallbackCart.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
        }
        if (deps.netcode?.isFiniteQuat(q)) {
          fallbackCart.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true);
        }
        if (deps.netcode?.isFiniteVec3(lv)) {
          fallbackCart.body.setLinvel({ x: lv[0], y: lv[1], z: lv[2] }, true);
        }
        if (deps.netcode?.isFiniteVec3(av)) {
          fallbackCart.body.setAngvel({ x: av[0], y: av[1], z: av[2] }, true);
        }
      }
    }
  }

  return { substeps, alpha, dt };
}

/**
 * Creates fresh timing state for the fixed-timestep game loop.
 *
 * @returns {GameLoopState}
 */
export function createGameLoopState() {
  return {
    lastT: performance.now(),
    accumulator: 0,
    simFrameIndex: 0,
  };
}

/**
 * Resets frame delta and accumulator (e.g. after host migration).
 *
 * @param {GameLoopState} loopState
 */
export function resetGameLoopTiming(loopState) {
  loopState.lastT = performance.now();
  loopState.accumulator = 0;
  resetReconciliationState();
}

/**
 * @typedef {any} GameLoopCallbacks
 * @property {() => boolean} [shouldSkipTiming] When true, skips dt/accumulator updates and
 *   both frame phases for this tick but keeps the loop running (menu overlay).
 * @property {(ctx: FrameContext) => void} onFrame Simulation + game logic: physics substeps,
 *   netcode, host fall detection, camera follow, etc.
 * @property {(ctx: FrameContext) => void} [onVisualUpdate] Post-physics phase: mesh sync,
 *   effects, HUD, and render. Typically delegates to {@link updateVisualsAndEffects}.
 * @property {(err: unknown) => void} [onStepError] Invoked when a frame throws a
 *   *recoverable* fault. The rAF loop continues (a transient bad frame should not freeze
 *   the tab).
 * @property {(err: unknown) => void} [onFatalError] Invoked once when a frame throws an
 *   *unrecoverable* wasm/physics fault (see {@link isUnrecoverableSimError}) or throws
 *   continuously past {@link MAX_STEP_ERROR_STREAK}. The sim has stopped stepping; the
 *   handler should bail to a safe state (e.g. return to menu). The outer rAF stays alive.
 * @property {() => boolean} [shouldPumpWhileHidden] True only while a hidden authoritative
 *   host must keep the live simulation advancing.
 * @property {(ctx: FrameContext) => void} [onAfterSim] After {@link onFrame}, before visuals.
 *   HOST-SNAP-PUMP-1: host snapshot broadcast shares the sim driver (rAF + hidden pump).
 * @property {(dt: number) => number} [scaleDt] Optional dt scaler (e.g. host slow-mo)
 *   applied before `loopState.accumulator` accumulates frame time.
 */

/**
 * Wasm/Rapier faults that poison the physics world for the rest of the session: once
 * thrown, the same body/world access re-throws on every subsequent frame. Blindly
 * rescheduling into that dead world (the old behavior) turns a single fault into an
 * unkillable death-loop that beacon-floods the error reporter — worse UX than a clean stop.
 */
const UNRECOVERABLE_SIM_ERROR_PATTERNS = [
  "recursive use of an object",
  "unsafe aliasing",
  "null pointer passed to rust",
  "already borrowed",
  "unreachable",
];

/**
 * @param {unknown} err
 * @returns {boolean} True when the error indicates an unrecoverable wasm/physics fault.
 */
function isUnrecoverableSimError(err) {
  if (typeof WebAssembly !== "undefined" && err instanceof WebAssembly.RuntimeError) {
    return true;
  }
  const message = err instanceof Error ? err.message : String(err ?? "");
  const lower = message.toLowerCase();
  return UNRECOVERABLE_SIM_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
}

/** A frame that throws this many times in a row is treated as unrecoverable (~1s at 60fps). */
const MAX_STEP_ERROR_STREAK = 60;

/**
 * Inter-frame gap (seconds) above which the loop treats the frame as a *resume* from a
 * pause/throttle rather than a slow frame. rAF is paused or throttled when the tab is
 * hidden, the window is occluded/unfocused, or during a long GC — and only the tab
 * hide/show case fires visibilitychange. Replaying that whole gap as physics catch-up is
 * the "hard stutter on refocus" from the playtest; above this threshold we drop the debt
 * and resume cleanly instead. 250ms is well past any legitimately slow frame (even Low
 * tier ~15fps = 66ms) so real gameplay hitches are unaffected.
 *
 * A genuine resume is ONE over-gap frame. When *every* frame is over the gap the device
 * is chronically slow (SwiftShader compat mode, an overloaded machine, the quickplay
 * join cold-load), not resuming — and zeroing the accumulator each frame would mean no
 * physics substep ever runs. For a non-host client, input is sampled inside the
 * prediction substep loop, so that failure mode is a cart permanently welded to spawn
 * (the NET-2 "stuck joiner" mechanism). Only the FIRST over-gap frame gets resume
 * treatment; consecutive ones step the sim with the normal clamped dt.
 */
const RESUME_GAP_S = 0.25;
const HOST_PUMP_FRAME_MS = 1000 / 60;

/**
 * @typedef {any} GameLoopDriver
 * @property {() => void} refresh Re-evaluates hidden-host authority immediately.
 * @property {() => boolean} isPumping Reports whether the scoped MessageChannel owns ticks.
 * @property {() => number} getPumpTickCount Monotonic count used to distinguish a live pump
 *   from a timer that never fired while hidden.
 */

/**
 * Starts the requestAnimationFrame loop and manages outer timing / accumulator bookkeeping.
 *
 * Each tick runs three logical phases when not skipped:
 * 1. `onFrame` — slow-mo dt, ambient visuals, {@link updateGameFlow}, {@link runPhysicsStep}
 * 2. `onVisualUpdate` — mesh sync, effects, HUD, render ({@link updateVisualsAndEffects})
 *
 * @param {GameLoopState} loopState Mutable timing state from {@link createGameLoopState}.
 * @param {GameLoopCallbacks} callbacks
 * @returns {GameLoopDriver}
 */
export function runGameLoop(loopState, callbacks) {
  const {
    onFrame,
    onAfterSim,
    onVisualUpdate,
    shouldSkipTiming,
    onStepError,
    onFatalError,
    shouldPumpWhileHidden,
    scaleDt,
  } = callbacks;

  // * Unrecoverable-error tripwire. Reset on any menu/overlay frame and after any fully
  // * successful frame, so a fresh session starts with a clean slate.
  let stepErrorStreak = 0;
  let fatalHandled = false;
  // * Consecutive over-RESUME_GAP frames. 0→1 is a genuine resume (drop debt); ≥2 means
  // * the device is chronically slow and the sim must keep stepping (see RESUME_GAP_S).
  let overGapStreak = 0;
  const frameDue = createFrameLimiter();
  /** @type {number | null} */
  let animationFrameId = null;
  /** @type {MessageChannel | null} */
  let pumpChannel = null;
  let lastPumpFrameAtMs = 0;
  let pumpTickCount = 0;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let pumpTimerId = null;

  function clearPumpTimer() {
    if (pumpTimerId != null) {
      clearTimeout(pumpTimerId);
      pumpTimerId = null;
    }
  }

  function wantsHostPump() {
    return document.hidden && Boolean(shouldPumpWhileHidden?.());
  }

  function stopHostPump() {
    clearPumpTimer();
    if (!pumpChannel) return;
    pumpChannel.port1.onmessage = null;
    pumpChannel.port1.close();
    pumpChannel.port2.close();
    pumpChannel = null;
  }

  function startHostPump() {
    if (pumpChannel) return;
    const channel = new MessageChannel();
    pumpChannel = channel;
    lastPumpFrameAtMs = performance.now();
    channel.port1.onmessage = () => {
      if (pumpChannel !== channel) return;
      if (!wantsHostPump()) {
        stopHostPump();
        scheduleNextFrame();
        return;
      }
      const now = performance.now();
      if (now - lastPumpFrameAtMs >= HOST_PUMP_FRAME_MS) {
        lastPumpFrameAtMs = now;
        pumpTickCount += 1;
        step(now);
      }
      if (pumpChannel === channel) {
        const elapsedSinceFrame = performance.now() - lastPumpFrameAtMs;
        if (elapsedSinceFrame < HOST_PUMP_FRAME_MS) {
          clearPumpTimer();
          pumpTimerId = setTimeout(() => {
            pumpTimerId = null;
            if (pumpChannel === channel) channel.port2.postMessage(null);
          }, Math.max(1, Math.ceil(HOST_PUMP_FRAME_MS - elapsedSinceFrame)));
        } else {
          channel.port2.postMessage(null);
        }
      }
    };
    channel.port2.postMessage(null);
  }

  function scheduleNextFrame() {
    if (wantsHostPump()) {
      if (animationFrameId != null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
      startHostPump();
      return;
    }

    stopHostPump();
    if (animationFrameId == null) {
      animationFrameId = requestAnimationFrame((now) => {
        animationFrameId = null;
        if (frameDue(now)) step(now);
        else scheduleNextFrame();
      });
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      resetGameLoopTiming(loopState);
    }
    scheduleNextFrame();
  });
  if (isDesktopRuntime()) {
    getDesktopBridge().onFocusChange((focused) => {
      if (focused) {
        resetGameLoopTiming(loopState);
      }
    });
  }

  function step(now) {
    if (shouldSkipTiming?.()) {
      // * Menu/overlay frame — no sim ran this tick, so clear the tripwire (a bail-to-menu
      // * recovery lands here, and the next real session must be able to trip fresh).
      stepErrorStreak = 0;
      fatalHandled = false;
      // * The next game frame's large dt (time spent in the menu) is a fresh resume.
      overGapStreak = 0;
      scheduleNextFrame();
      return;
    }

    try {
      let dt = Math.max(0, (now - loopState.lastT) / 1000);
      loopState.lastT = now;
      // * Netcode-harness loop-liveness counters (tools/netharness.mjs) — lets the rig tell a
      // * starved/throttled joiner loop from a real netcode stall. Off unless ?nettest set the
      // * flag; the guard is a single property read per frame in normal play.
      const overGap = dt > RESUME_GAP_S;
      overGapStreak = overGap ? overGapStreak + 1 : 0;
      const isResume = overGap && overGapStreak === 1;
      recordMatchFrameForTelemetry(dt * 1000, isResume);
      // * PERF-PASS-1: hoisted so the callback timing below can reach the same counter object
      // * and the same gate. Stays null in ordinary play, which is what keeps that path free.
      let d = null;
      if (typeof window !== "undefined" && (window.__ccNetTest || window.__ccDiagActive)) {
        // * Read+reset every gated frame (not just longframe ones) so the latch reflects
        // * "hidden/blurred during THIS gap" — reading it only inside the dt>0.1 branch
        // * below would let a hide/blur from an unrelated earlier frame leak onto a later,
        // * unrelated long frame.
        const { hiddenDuringGap, blurredDuringGap } = readAndResetGapFocusLatch();
        d = window.__ccLoopDbg =
          window.__ccLoopDbg || {
            frames: 0, resumeZeroed: 0, chronicSlow: 0, maxDt: 0, lastDt: 0, over33: 0, over66: 0,
            timed: 0, sumMs: 0, over16: 0, simMs: 0, visMs: 0,
            visSyncMs: 0, visFxMs: 0, visHudMs: 0, visRenderMs: 0,
          };
        d.frames += 1;
        d.lastDt = dt;
        if (dt > d.maxDt) d.maxDt = dt;
        if (isResume) d.resumeZeroed += 1;
        else if (overGap) d.chronicSlow = (d.chronicSlow || 0) + 1;
        // * Sub-longframe hitch counters (run-4): the non-host video showed ~67ms stalls
        // * every ~1.1s — under the 100ms event threshold, so bundles carried no trace.
        // * Counters are cheap and make "how hitchy was this round" a probe read.
        if (dt > 0.033 && !isResume) {
          d.over33 = (d.over33 || 0) + 1;
          if (dt > 0.066) d.over66 = (d.over66 || 0) + 1;
        }
        // * PERF-PASS-1: the 60fps bar. `over33`/`over66` cannot see 16.7ms, so nothing in the
        // * repo could answer "did this build hold 60 on that machine". `sumMs / timed` IS the
        // * mean exactly and `1000 * timed / sumMs` is avg fps — no histogram needed for a
        // * mean-based bar. Accumulated HERE, beside over33, because this block runs before the
        // * clamp below: at the callback site `dt` is already min(dt, 0.05) and zeroed on resume,
        // * which would cap every frame at 50ms and record resumes as 0 and corrupt the mean.
        // * `timed` is the shared denominator for sumMs/simMs/visMs — see the callback site.
        if (!isResume) {
          d.timed += 1;
          d.sumMs += dt * 1000;
          if (dt > 0.0167) d.over16 += 1;
        }
        // * Hitch forensics: individual long frames land in the diag event ring with
        // * timestamps, so an F8 bundle shows WHEN the hitches hit relative to KOs,
        // * announcer lines, and boot phases — maxDt alone can't. Rate-limited so a
        // * hitch storm can't flush the ring.
        // * Run-7 P0: also stamp focus/visibility + overlapping Long Tasks so the next
        // * friend F8 can separate main-thread blocks (lt[]) from alt-tab/occlusion
        // * (hidden/focused) and empty-lt scheduled gaps (Chrome/GPU wait).
        // * `hidden`/`focused` are instantaneous — sampled now, after rAF resumed — so a
        // * genuinely backgrounded gap and a genuine focused stall both read
        // * hidden:false/focused:true here (the tab flips back before this code runs).
        // * `hiddenDuringGap`/`blurredDuringGap` are the latched versions: true if the tab
        // * was hidden or unfocused at ANY point during this specific gap, which is what
        // * actually disambiguates the two.
        if (dt > 0.1 && now - _lastLongFrameLogMs > 500) {
          _lastLongFrameLogMs = now;
          const dtMs = Math.round(dt * 1000);
          const gapStart = now - dt * 1000;
          const focus = getFocusSnapshot();
          const lt = longTasksForGap(gapStart, now);
          // * Named-span attribution: when lt[] is the usual "unknown|window", these say
          // * WHICH instrumented system (vfx.shatter / pa.sting / physics.step) ran inside
          // * the frozen window. Empty spans + empty lt on a focused freeze ⇒ GC / GPU wait.
          const spans = spansOverlapping(gapStart, now);
          recordDiagEvent("perf", "longframe", {
            dtMs,
            resume: isResume,
            hidden: focus.hidden,
            vis: focus.vis,
            focused: focus.focused,
            hiddenDuringGap,
            blurredDuringGap,
            lt,
            ltN: lt.length,
            spans,
            spanN: spans.length,
          });
        }
      }
      if (isResume) {
        // * Resume from a pause/throttle (tab hidden, window occluded/unfocused, long GC).
        // * Don't replay the gap as a physics catch-up burst — that's the hard hitch on
        // * refocus. Drop the accumulated debt and render one fresh, motionless frame; the
        // * next frame resumes at normal cadence. Complements the visibilitychange reset
        // * (which only fires for true tab hide/show, not occlusion/defocus throttling).
        loopState.accumulator = 0;
        dt = 0;
      } else {
        // * Normal frame — or a chronically slow device where every frame is over the gap
        // * (overGapStreak ≥ 2): clamp and keep stepping so input sampling and physics
        // * still run (slow, not frozen). A real resume never has two over-gap frames in
        // * a row, so the refocus-stutter fix is unaffected.
        dt = Math.min(dt, 0.05);
      }
      const rawDt = dt;
      dt = scaleDt ? scaleDt(rawDt) : rawDt;
      loopState.accumulator += dt;
      loopState.simFrameIndex += 1;

      const frameCtx = { now, dt, rawDt, loopState };
      // * PERF-PASS-1: main-thread split. `simMs` = gameflow + physics, `visMs` = mesh sync,
      // * effects, HUD and render submit. PERF-CLASSIC-IGPU-1 splits visMs further inside
      // * updateVisualsAndEffects (visSync / visFx / visHud / visRender). Read as
      // * cpuMean = (simMs + visMs) / timed against mean = sumMs / timed; the remainder is
      // * present-wait plus any main-thread work outside these two calls — it is NOT a
      // * GPU timer, which is why nothing here is named gpu*.
      // * Gated on `d` (null unless ?diag / ?nettest) so ordinary play pays no performance.now(),
      // * and on the same `!isResume` as `timed` — a resume frame still runs both callbacks, so
      // * timing it while excluding it from the denominator would inflate the CPU mean.
      if (d && !isResume) {
        const simStart = performance.now();
        onFrame(frameCtx);
        // * HOST-SNAP-PUMP-1: host snaps after sim, still inside simMs (wire serialize is CPU).
        onAfterSim?.(frameCtx);
        const visStart = performance.now();
        onVisualUpdate?.(frameCtx);
        const visEnd = performance.now();
        d.simMs += visStart - simStart;
        d.visMs += visEnd - visStart;
      } else {
        onFrame(frameCtx);
        onAfterSim?.(frameCtx);
        onVisualUpdate?.(frameCtx);
      }

      // * Full frame succeeded — clear the unrecoverable-error tripwire.
      stepErrorStreak = 0;
      fatalHandled = false;

      scheduleNextFrame();
    } catch (err) {
      stepErrorStreak += 1;
      const unrecoverable = isUnrecoverableSimError(err) || stepErrorStreak >= MAX_STEP_ERROR_STREAK;

      if (unrecoverable) {
        // * A poisoned wasm world re-throws on every body access, so the old "always
        // * reschedule" path beacon-flooded the reporter and buried the first (diagnostic)
        // * stack. Log it once, hand off to recovery (bail to menu), and keep the outer
        // * rAF alive so the menu still animates — once menuVisible flips true, the
        // * shouldSkipTiming branch above stops running onFrame against the dead world.
        if (!fatalHandled) {
          fatalHandled = true;
          console.error("[gameLoop] Unrecoverable sim error — bailing to menu:", err);
          sendErrorLogLimited(err, { context: "gameLoopFatal", streak: stepErrorStreak });
          recordDiagEvent("error", "fatal", {
            message: err instanceof Error ? err.message : String(err),
            streak: stepErrorStreak,
          });
          try {
            onFatalError?.(err);
          } catch (recoveryErr) {
            console.error("[gameLoop] onFatalError handler threw:", recoveryErr);
          }
        }
        scheduleNextFrame();
        return;
      }

      console.error("[gameLoop] Step error:", err);
      sendErrorLogLimited(err, { context: "gameLoop" });
      recordDiagEvent("error", "step", {
        message: err instanceof Error ? err.message : String(err),
        streak: stepErrorStreak,
      });
      onStepError?.(err);
      // * Transient fault — recovering next frame beats a frozen tab.
      scheduleNextFrame();
    }
  }

  scheduleNextFrame();
  return {
    refresh: scheduleNextFrame,
    isPumping: () => pumpChannel != null,
    getPumpTickCount: () => pumpTickCount,
  };
}
