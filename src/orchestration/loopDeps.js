import { contactPresentation } from "./simPresentation.js";
import { noteHit } from "../scoring/combatFeedback.js";
// loopDeps.js — visual / gameFlow / physics deps + host-tab pump (MAIN-1 Lever F)
// Mechanical extract from main(); attachDeps behavior unchanged.

import * as Simulation from "../simulation.js";
import * as Entities from "../entities.js";
import * as Netcode from "../netcode.js";
import * as GameState from "../stores/gameStore.js";
import * as HUD from "../hud.js";
import * as Input from "../input.js";
import * as AudioManager from "../audioManager.js";
import * as GroceryPool from "../effects/groceryPool.js";
import {
  pauseBasketSpillsForReplay,
  setThemedBasketVisible,
  spillCupBasket,
  spillViewPosition,
  triggerThemedBasketSpill,
} from "../effects/basketVisuals.js";
import { updateCartVisuals } from "../carts/cart.js";
import { triggerCartShatter } from "../cartShatter.js";
import {
  getDirectiveKoRewardMultiplier,
  onHostSpill as directiveOnHostSpill,
} from "../directives/directiveEngine.js";
import { getBlueLightView, getRulesetKoRewardMultiplier } from "../modes/blueLightSpecial.js";
import { getCheckoutRush, onCheckoutRam, stepCheckoutRush } from "../modes/checkoutRound.js";
import { getBossFight, stepBossFight } from "../modes/bossRound.js";
import { getStaffRefreshments, stepStaffRefreshments } from "../modes/staffRefreshmentsRound.js";
import { showCheckoutImpact } from "../modes/checkoutVisuals.js";
import { resolveCargoSpill } from "../physics/spill.js";
import { announcerDirectorOnFall } from "../announcer/announcerDirector.js";
import { recordDiagEvent } from "../utils/diagnostics.js";
import { MSG } from "../config.js";

/** Host-away toast delay after tab hide (HOST-TAB-1). */
const HOST_AWAY_AFTER_MS = 10_000;

/**
 * Host-tab lifecycle + game-loop phase dependency bundles for gameContext.attachDeps.
 * Call {@link createLoopDeps} early for host-tab hooks; call `attachPhaseDeps` once
 * all cart/round/level closures exist.
 *
 * @param {object} deps
 * @param {() => { refresh?: () => void, getPumpTickCount?: () => number } | null} deps.getGameLoopDriver
 */
export function createLoopDeps(deps) {
  const { getGameLoopDriver } = deps;
  const detectGameMode = () => Netcode.detectGameMode();

  /** @type {ReturnType<typeof setTimeout> | null} */
  let hostAwayTimerId = null;
  let spillEventSeq = 0;
  /** @type {((slotIndex: number) => boolean) | null} */
  let forceBasketSpillImpl = null;

  function shouldPumpHiddenHost() {
    const phase = GameState.getRoundState().phase;
    const mode = detectGameMode();
    return (
      Netcode.getIsHost()
      && (mode === "quickplay" || mode === "friends")
      && (phase === "countdown" || phase === "running")
    );
  }

  function clearHostAwayTimer() {
    if (hostAwayTimerId == null) return;
    clearTimeout(hostAwayTimerId);
    hostAwayTimerId = null;
  }

  function armHostAwayTimerIfNeeded() {
    const mode = detectGameMode();
    if (
      !document.hidden
      || (mode !== "quickplay" && mode !== "friends")
      || !shouldPumpHiddenHost()
    ) {
      clearHostAwayTimer();
      return;
    }
    if (hostAwayTimerId != null) return;
    hostAwayTimerId = setTimeout(() => {
      hostAwayTimerId = null;
      if (document.hidden && shouldPumpHiddenHost()) Netcode.sendHostAway();
    }, HOST_AWAY_AFTER_MS);
  }

  function refreshHiddenHostLifecycle() {
    getGameLoopDriver()?.refresh();
    armHostAwayTimerIfNeeded();
  }

  /**
   * Build visual / gameFlow / physics bundles and attach them to gameContext.
   * @param {any} phase
   */
  function attachPhaseDeps(phase) {
    const {
      gameCtx,
      sharedLoopGetters,
      // visual
      netTargetPosScratch,
      cartLinvelScratch,
      cartAngvelScratch,
      onAutoQualityStepDown,
      buildCartMaterialCache,
      colorHexForSlot,
      isMuted,
      getSfxVolume,
      isMenuVisible,
      getHud,
      leaderHum,
      updateResultsOverlay,
      positionNameLabels,
      composer,
      scene,
      camera,
      labelRenderer,
      canvas,
      cart,
      getArcadePass,
      fpsState,
      updateTouchControlsVisibility,
      // gameFlow / sim
      getLocalCart,
      scheduleRespawn,
      scheduleStuckRespawn,
      onCartOutOfPlay,
      maybeTriggerNpcOpportunisticRamBoost,
      maybeTriggerNpcOpportunisticHop,
      endRound,
      onLocalKoConfirm,
      onLocalKillConfirm,
      onLocalDoomed,
      onArenaKoFlash,
      getAllCartsRef,
      getWorld,
      getEventQueue,
      getBoothColliderHandles,
      getBollardColliderHandles,
      getRecordColliderHandles,
      getPitWallColliderHandle,
      getAiAxis,
      getSpawnTrashBurstRef,
      triggerLocalRamShake,
      triggerLocalHitTaken,
      squashCartsOnImpact,
      triggerRamBoost,
      onBoostRelease,
      onBoostCancel,
      onHopLand,
      onAcLauncherFired,
      triggerSpillNetcode,
      stopChargeSfxForCart,
    } = phase;

    const visualDeps = {
      ...sharedLoopGetters,
      netTargetPosScratch,
      cartLinvelScratch,
      cartAngvelScratch,
      onAutoQualityStepDown,
      updateCartVisuals,
      buildCartMaterialCache,
      colorHexForSlot,
      isMuted,
      getSfxVolume,
      isMenuVisible,
      getAxis: Input.getAxis,
      get hud() { return getHud(); },
      leaderHum,
      HUD,
      getYouConnId: () => Netcode.getYouConnId(),
      getFloorY: Simulation.sampleZoneFloorY,
      updateResultsOverlay,
      positionNameLabels,
      labelScene: cart?.labelScene ?? scene,
      composer,
      scene,
      camera,
      labelRenderer,
      canvas,
      getKillFlash: () => cart.getKillFlash(),
      getImpactPulse: () => cart.getImpactPulse(),
      getHitStop: () => cart.getHitStop(),
      getArcadePass,
      fpsState,
      updateTouchControlsVisibility,
    };

    function presentSpill({ cartRef, slotIndex, viewPos, quat, vel, spillCount, fillLevel, cargoBay, eventId }) {
      const handledThemed = triggerThemedBasketSpill({
        scene,
        cartId: String(slotIndex),
        basketId: cartRef?.cartBasketId,
        cart: cartRef,
        pos: viewPos,
        quat,
        vel,
        count: spillCount,
        fillLevel,
        eventId,
      });
      if (!handledThemed) {
        GroceryPool.triggerSpill(String(slotIndex), viewPos, quat, vel, spillCount, cargoBay || cartRef?.cargoBay || null, eventId);
      }
      // * Always clear every cargoBay under the cart mesh (ref can be stale after rebuild).
      GroceryPool.hideCargoBay(cartRef || cargoBay);
      setThemedBasketVisible(cartRef, false);
    }

    function resolveSpill(cartRef, slotIndex, pos, quat, vel, cargoBay, fromFall, nowMs) {
      if (getCheckoutRush() || getBossFight()) return;
      const hostSeq = typeof Netcode.getHostSeq === "function" ? Netcode.getHostSeq() : 0;
      const eventId = `s${hostSeq}.${slotIndex}.${++spillEventSeq}`;
      const viewPos = fromFall ? spillViewPosition(cartRef, getLocalCart(), pos) : pos;
      // Preserve the recorded order of debris body operations and cargo changes.
      const { count: spillCount, fillLevel } = resolveCargoSpill(
        cartRef, nowMs,
        (count, level) => presentSpill({
          cartRef, slotIndex, viewPos, quat, vel, spillCount: count, fillLevel: level, cargoBay, eventId,
        }),
        () => directiveOnHostSpill(slotIndex),
      );
      triggerSpillNetcode(slotIndex, pos, quat, vel, cargoBay, spillCount, eventId, fillLevel);
    }

    const gameFlowDeps = {
      ...sharedLoopGetters,
      detectGameMode,
      getLastHitBy: () => GameState.getLastHitBy(),
      // * Per-arena kill-zone classifier for buildKOEvent (Storerooms corner voids → 2×).
      classifyKillZone: Simulation.classifyLevelKillZone,
      // * Living Store directive KO-reward boost (Double Bag). Dep-injected so koEvent.js
      // * stays a leaf module; the falls[] wire carries the boosted reward to clients.
      getDirectiveKoRewardMultiplier,
      // Only the objective can score, including during Sudden Death.
      getRulesetKoRewardMultiplier: () => getCheckoutRush() ? 0 : getRulesetKoRewardMultiplier(),
      isZoneScoringActive: () => getCheckoutRush() !== null || getBlueLightView() !== null,
      getLocalCart,
      scheduleRespawn,
      scheduleStuckRespawn,
      doRespawn: Entities.doRespawn,
      onCartOutOfPlay,
      maybeTriggerNpcOpportunisticRamBoost,
      maybeTriggerNpcOpportunisticHop,
      endRound,
      // * CLUTCH-SLOMO-1: deferred SD win drives the host slow-mo from gameFlow.
      setSlowMoActive: (...args) => gameCtx.getSlowMoDeps().setSlowMoActive(...args),
      setSlowMoStartMs: (...args) => gameCtx.getSlowMoDeps().setSlowMoStartMs(...args),
      addScore: GameState.addScore,
      isScoreTied: GameState.isScoreTied,
      setSuddenDeath: GameState.setSuddenDeath,
      setLocalCombo: GameState.setLocalCombo,
      colorHexForSlot,
      get hud() { return getHud(); },
      sendHostRound: () => Netcode.sendHostRound(),
      getPartySocket: () => Netcode.getPartySocket(),
      queueHostFallEvent: Netcode.queueHostFallEvent,
      onKoConfirmPreview: (preview) => {
        const localSlotIndex = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
        if (preview.attackerSlotIndex === localSlotIndex) {
          onLocalKoConfirm(preview.victimSlotIndex);
        }
        Netcode.sendP2PEvent({ type: MSG.koConfirm, ...preview });
      },
      onLocalKillConfirm,
      onLocalDoomed,
      onArenaKoFlash,
      onGaryImpact: impact => cart.onBossImpact?.(impact),
      onAnnouncerFall: announcerDirectorOnFall,
      getYouConnId: () => Netcode.getYouConnId(),
      getScene: () => scene,
      triggerCartShatter,
      onSpill: (slotIndex, pos, quat, vel, cargoBay, nowMs) => {
        const carts = getAllCartsRef();
        const cartRef = carts?.[slotIndex];
        resolveSpill(cartRef, slotIndex, pos, quat, vel, cargoBay, true, nowMs);
      },
      onCartRespawn: (slotIndex) => {
        Netcode.clearOptimisticSpillForSlot?.(slotIndex);
      },
      getWorld,
      getBoothColliderHandles,
    };

    const hostSimCallbacks = {
      isReconcileReplay: false,
      allowsPowerCombo: () => !getCheckoutRush() && !getBlueLightView() && !getBossFight() && !getStaffRefreshments(),
      onPowerCombo: HUD.notePowerCombo,
      onCreditedRam(index, pos) {
        getBossFight()?.ram(index);
        const rush = getCheckoutRush();
        if (!rush) return;
        const dropped = onCheckoutRam(index, pos);
        if (!dropped) return;
        const { load, vx, vz } = rush.slots[index];
        const handled = spillCupBasket({
          cart: getAllCartsRef()?.[index], scene, pos, vel: { x: vx, z: vz },
          fillLevel: load + dropped, retained: load,
        });
        if (!handled) showCheckoutImpact(rush, index, pos, dropped);
      },
      onHostObjectiveStep(carts, dt) {
        if (getBossFight()) stepBossFight(carts, dt);
        else if (getStaffRefreshments()) stepStaffRefreshments(carts, dt);
        else stepCheckoutRush(carts, dt);
      },
      getAxis: Input.getAxis,
      getAiAxis,
      onLocalHit: (slot, boosted, intensity) => noteHit(slot, boosted, undefined, intensity),
      onSoftContact: (closing01) => AudioManager.playContactTap(closing01),
      ...contactPresentation({
        playCollision: (intensity, opts) => AudioManager.playCartCrash(intensity, opts),
        spawnTrashBurst: getSpawnTrashBurstRef(),
        onLocalRamImpact: triggerLocalRamShake,
        onLocalHitTaken: triggerLocalHitTaken,
        onCartImpactSquash: squashCartsOnImpact,
        noteOptimisticCollisionFx: (a, b, r) => Netcode.noteOptimisticCollisionFx(a, b, r),
        playFloorImpact: (i = 0.5) => {
          const id = AudioManager.playSfx("floor", undefined, { volume: 0.45 + Math.min(Math.max(i, 0), 1) * 0.55 });
          // * ZAN-BOLLARD-PT-1 diag (?diag only): did the impact sound actually play?
          recordDiagEvent("sim", "impact_play", { key: "floor", id, intensity: i });
          return id;
        },
        // * ZAN-BOLLARD-PT-1: the edge clang uses its own metallic sample (clang.opus,
        // * Wyatt-supplied). The floor thud was inaudible in the mix and the hop thump
        // * was a stopgap — the bollard/gnomon/booth clang now has a distinct voice.
        playEdgeImpact: (i = 0.5) => {
          const id = AudioManager.playSfx("clang", undefined, { volume: 0.45 + Math.min(Math.max(i, 0), 1) * 0.55 });
          // * ZAN-BOLLARD-PT-1 diag (?diag only): play result + live howl/global state.
          recordDiagEvent("sim", "impact_play", {
            key: "clang",
            id,
            intensity: i,
            ...AudioManager.getSfxPlayDiagnostics?.("clang"),
          });
          return id;
        },
      }),
      // * Sim re-arms charge while boostHeld after reconcile cancel (NH-BOOST).
      triggerRamBoost,
      onBoostRelease,
      onBoostCancel,
      onHopLand,
      onAcLauncherFired,
      onSpill: (spillCart, nowMs) => {
        if (!spillCart?.body) return;
        const pos = spillCart.body.translation();
        const quat = spillCart.body.rotation();
        const vel = spillCart.body.linvel();
        const cargoBay = spillCart.cargoBay;
        resolveSpill(spillCart, spillCart.slotIndex, pos, quat, vel, cargoBay, false, nowMs);
      },
      get partySocket() { return Netcode.getPartySocket(); },
      get recordColliderHandles() { return getRecordColliderHandles(); },
      get pitWallColliderHandle() { return getPitWallColliderHandle(); },
      get boothColliderHandles() { return getBoothColliderHandles(); },
      get bollardColliderHandles() { return getBollardColliderHandles(); },
      resolveCartForConn: (connId) => {
        const idx = Netcode.strictSlotIndexForConn(connId);
        return idx >= 0 ? (getAllCartsRef()?.[idx] ?? null) : null;
      },
    };

    const clientSimCallbacks = {
      ...hostSimCallbacks,
      getAiAxis: null,
      // * SIM-CALLBACK-FREEZE-1: the spread above invokes hostSimCallbacks' getters once and
      // * copies their results — pit/booth/record handles are still empty pre-arena-load, so a
      // * plain copy would freeze the non-host bundle on those empties and misclassify every
      // * environment contact as "floor". Re-declare the getters to keep the client bundle live.
      get partySocket() { return Netcode.getPartySocket(); },
      get recordColliderHandles() { return getRecordColliderHandles(); },
      get pitWallColliderHandle() { return getPitWallColliderHandle(); },
      get boothColliderHandles() { return getBoothColliderHandles(); },
      get bollardColliderHandles() { return getBollardColliderHandles(); },
      onSpill: (spillCart, nowMs) => {
        const localSlot = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
        // * Non-host client only predicts tip-over spills for own local cart;
        // * remote cart & NPC spills are driven authoritatively by host MSG.spill broadcast.
        if (spillCart?.slotIndex !== localSlot) return;
        Netcode.noteOptimisticSpill?.(spillCart.slotIndex);
        hostSimCallbacks.onSpill(spillCart, nowMs);
      },
    };

    // Replay shares the live Rapier world. Only live steps should move cosmetic debris.
    /** @type {any[]} */
    const pausedDebris = [];
    const physicsDeps = {
      pauseSpillsForReplay() {
        GroceryPool.pauseSpillsForReplay(pausedDebris);
        pauseBasketSpillsForReplay(pausedDebris);
      },
      resumeSpillsAfterReplay() {
        for (const body of pausedDebris) body.setEnabled(true);
        pausedDebris.length = 0;
      },
      ...sharedLoopGetters,
      get world() { return getWorld(); },
      get eventQueue() { return getEventQueue(); },
      getAllCartsRef,
      getLocalCart,
      shouldUseClientPrediction: () => Netcode.shouldUseClientPrediction(),
      ...gameCtx.getSlowMoDeps(),
      getSkipNextPhysicsStep: () => Netcode.getSkipNextPhysicsStep(),
      setSkipNextPhysicsStep: (skip) => Netcode.setSkipNextPhysicsStep(skip),
      getRemoteInputsByConnId: () => Netcode.getRemoteInputsByConnId(),
      getHostMigrationFreezeUntilMs: () => Netcode.getHostMigrationFreezeUntilMs(),
      updateRemoteCartNetTargets: (idx) => Netcode.updateRemoteCartNetTargets(idx),
      syncRemoteCartBodiesForPrediction: (idx, snapshot) => Netcode.syncRemoteCartBodiesForPrediction(idx, snapshot),
      sampleAuthoritativeCartState: (idx) => Netcode.sampleAuthoritativeCartState(idx),
      runFixedPhysicsStep: Simulation.runFixedPhysicsStep,
      getSimulationCallbacks: (isHost) => (isHost ? hostSimCallbacks : clientSimCallbacks),
      getPendingInputs: () => Netcode.getPendingInputs(),
      prunePendingInputs: (ackSeq, options) => Netcode.prunePendingInputs(ackSeq, options),
      getLatestSnap: () => Netcode.getLatestSnap(),
      applySnapshotToCartBody: (cartBody, snap) => Netcode.applySnapshotToCartBody(cartBody, snap),
      doRespawn: Entities.doRespawn,
      // * Reconcile replay ends charge without boost fanfare (SFX stop only).
      stopChargeSfxForCart: (c) => cart.stopChargeSfxForCart(c),
      drainBufferedLocalHop: (nowMs) => cart.drainBufferedLocalHop?.(nowMs),
      netcode: Netcode,
    };

    // * Expose real production spill route for host-gated __ccDiag.control.forceBasketSpill.
    forceBasketSpillImpl = (slotIndex) => {
      const carts = getAllCartsRef();
      const cartRef = carts?.[slotIndex];
      if (!cartRef?.body) return false;
      cartRef.hasSpilled = true;
      hostSimCallbacks.onSpill(cartRef);
      return true;
    };

    gameCtx.attachDeps({
      visual: visualDeps,
      gameFlow: gameFlowDeps,
      physics: physicsDeps,
    });

    return { visualDeps, gameFlowDeps, physicsDeps, hostSimCallbacks, clientSimCallbacks };
  }

  return {
    shouldPumpHiddenHost,
    clearHostAwayTimer,
    armHostAwayTimerIfNeeded,
    refreshHiddenHostLifecycle,
    attachPhaseDeps,
    forceBasketSpill: (slotIndex) => (forceBasketSpillImpl ? forceBasketSpillImpl(slotIndex) : false),
  };
}
