import { stepSurfaceFx } from "./effects/surfaceFx.js";
import { stepContactFx, poseRoundEvents } from "./effects/contactFx.js";
// frameVisuals.js — post-physics visual sync, effects, HUD, and render pass

import * as THREE from "three";
import { beginCartSilhouettes, endCartSilhouettes, updateRespawnView } from "./effects/cameraView.js";
import * as Effects from "./effects.js";
import * as ContactShadows from "./contactShadows.js";
import { updateCartFace } from "./carts/cartFace.js";
import { replayRecorder } from "./effects/replayTape.js";
import { updateCupActor } from "./carts/cupActors.js";
import { getCupMatch, getCupTraits } from "./progression/shiftCups.js";
import { clamp } from "./utils.js";
import {
  applyThemeColorToCache,
  applyThemeLeaderGlow,
  applyThemeChargeGlow,
  boostChargeProgress01,
} from "./carts/cartThemes.js";
import { updateShatterEffect } from "./cartShatter.js";
import { prepareSpillPasses } from "./effects/spillScatter.js";
import * as GroceryPool from "./effects/groceryPool.js";
import { updateCargoLoad } from "./cargoLoad.js";
import { updateBasketVisuals } from "./effects/basketVisuals.js";
import { updateDirectiveEngine, getActiveDirective } from "./directives/directiveEngine.js";
import { getEffectiveBoostChargeTimeMs } from "./directives/directiveModifiers.js";
import { updateBlueLight, getBlueLightView } from "./modes/blueLightSpecial.js";
import { updateStaffRefreshmentsRound } from "./modes/staffRefreshmentsRound.js";
import { updateBlueLightVisuals } from "./modes/blueLightVisuals.js";
import { getCheckoutRush } from "./modes/checkoutRound.js";
import { updateCheckoutVisuals } from "./modes/checkoutVisuals.js";
import { updateMatchTips } from "./ui/matchTips.js";
import { updateWaterDeathFx } from "./effects/waterDeathFx.js";
import { updateBillboardMatch } from "./effects/billboard.js";
import { updateKoHitmarkers } from "./effects/koHitmarkerFx.js";
import { rememberGuestApproach, updateCinematicImpacts } from "./effects/cinematicImpacts.js";
import { playBoostBleed } from "./sfxSynth.js";
import { missedBoost, sampleRamApproach, updateFlyby, updateRamRise } from "./effects/ramApproach.js";
import { setSfxRate, updateFallAudio, updateWheelRoll } from "./audioManager.js";
import { poseHop } from "./effects/hopMotion.js";
import { sampleCartMotion, poseCartMotion } from "./effects/cartMotion.js";
import { updateBoostReady, shoveHaze, wheelFeedback } from "./effects/wheelFeedback.js";
import { resetCartSounds, updateCartSounds } from "./effects/cartSounds.js";
import { getCurrentLevelId } from "./levels/levelManager.js";
import { getLastForwardAxis } from "./input.js";
import { cargoFillLevelFor } from "./physics/spill.js";
import { getWebGpuUltraFx } from "./scene.js";
import { setArenaReactiveLeaderHex, setArenaSuddenDeathMode } from "./levels/arenaReactiveLights.js";
import { settingsStore } from "./stores/settingsStore.js";
import { tickAutoQuality } from "./utils/autoQuality.js";
import { tickBlackFrameMonitor } from "./utils/blackFrameMonitor.js";
import { frameBudgetAllow } from "./utils/frameBudget.js";
import { isComposerBypassActive } from "./scene.js";
import { driveMotionBlur } from "./graphics/motionBlur.js";
import { mark, timeLoopMs } from "./utils/perfSpans.js";
import { resetRendererInfoFrame } from "./utils/rendererInfo.js";
import { applyDisplayPoseFollow } from "./netcode/displayPoseFollow.js";
import { applyIntroCartPose } from "./ui/arenaIntroPaths.js";


/** Last round phase seen by results overlay — used to hide overlay once when leaving podium. */
let lastResultsOverlayPhase = null;

/** This frame's Blue Light view (module scratch — reassigned per frame, never retained). */
let _blueLightView = null;

const _reducedMotionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

const _interpPrevQuat = new THREE.Quaternion();
const _interpCurrQuat = new THREE.Quaternion();

// * Per-cart physics state scratch for the visual sync loop. Rapier getters
// * (translation/rotation/linvel/angvel) each allocate a fresh JS object at the
// * WASM boundary; caching into these plain objects collapses 4-6 allocs/cart/frame
// * down to 4 (one fetch), with the cached values reused by mesh sync + visuals + shadows.
const _visPos = { x: 0, y: 0, z: 0 };
const _visRot = { x: 0, y: 0, z: 0, w: 1 };
const _visLinvel = { x: 0, y: 0, z: 0 };
const _visAngvel = { x: 0, y: 0, z: 0 };

// * KO hit-stop blend scratch: frozen pose captured before the sync write, lerped
// * toward the fresh physics pose during the post-stop blend window.
const _hitStopPos = new THREE.Vector3();
const _hitStopQuat = new THREE.Quaternion();
/** Reconcile visual-offset scratch (world-Y heading twist) — see gameLoop.js capture side. */
const _reconYawQuat = new THREE.Quaternion();
const _yUpAxis = new THREE.Vector3(0, 1, 0);
const _localDisplayTarget = new THREE.Vector3();
const _localDisplayRotation = new THREE.Quaternion();
const _spectatorPosition = new THREE.Vector3();

/** Prepare once after physics, before both camera update and mesh rendering. */
export function prepareLocalCartDisplayPose(cart, alpha, visualOffset, dt, prediction, blendFromHitStop = false) {
  if (!cart?.body) return;
  const p = cart.body.translation();
  const q = cart.body.rotation();
  const prev = cart.prevPosition || p;
  const prevQ = cart.prevRotation || q;
  const a = alpha == null ? 1 : clamp(alpha, 0, 1);
  _localDisplayTarget.set(
    prev.x + (p.x - prev.x) * a,
    prev.y + (p.y - prev.y) * a + visualOffset,
    prev.z + (p.z - prev.z) * a,
  );
  _localDisplayRotation.set(prevQ.x, prevQ.y, prevQ.z, prevQ.w);
  _interpCurrQuat.set(q.x, q.y, q.z, q.w);
  _localDisplayRotation.slerp(_interpCurrQuat, a);
  const correction = cart._reconcileVisOffset;
  if (correction) {
    _localDisplayTarget.x += correction.x;
    _localDisplayTarget.y += correction.y;
    _localDisplayTarget.z += correction.z;
    _reconYawQuat.setFromAxisAngle(_yUpAxis, correction.yaw);
    _localDisplayRotation.premultiply(_reconYawQuat);
    // Decay only the correction error. Ordinary driving is never low-pass filtered.
    let posDecay = Math.exp(-(prediction?.reconcilePosRate ?? 3.2) * dt);
    // Launches and queued host updates have a short deadline. Consume only the offset
    // over that interval, so new steering and ordinary motion remain immediate.
    if (correction.catchupLeft > 0) {
      const remaining = Math.max(0, correction.catchupLeft - dt);
      posDecay = remaining / correction.catchupLeft;
      correction.catchupLeft = remaining;
    }
    const rotDecay = Math.exp(-(prediction?.reconcileRotRate ?? 2.5) * dt);
    correction.x *= posDecay;
    correction.y *= posDecay;
    correction.z *= posDecay;
    correction.yaw *= rotDecay;
  }
  if (!cart._displayPos) cart._displayPos = new THREE.Vector3();
  if (!cart._displayQuat) cart._displayQuat = new THREE.Quaternion();
  if (blendFromHitStop && cart._displayReady) {
    const blend = 1 - Math.pow(0.25, dt * 60);
    cart._displayPos.lerp(_localDisplayTarget, blend);
    cart._displayQuat.slerp(_localDisplayRotation, blend);
  } else {
    applyDisplayPoseFollow(cart._displayPos, cart._displayQuat, _localDisplayTarget, _localDisplayRotation);
  }
  cart._displayReady = true;
}

// * Living Cargo per-frame context scratch (no per-frame object literal).
const _cargoCtx = { localSlotIndex: -1, netSlots: /** @type {Array<any>} */ ([]), roundPhase: "" };
const wheelFootprint = { grounded: 0, overVoid: 0 };

// * Arcade-pass Sudden Death juice smoothing — avoids hard on/off pops.
let _arcadeSuddenDeathSmoothed = 0;

// * PERF-WARM: round-start render probe. The post-`carts-ready` freeze (§4 of the
// * PERF-WARM handover) is unattributed by any warm.* span — the leading suspect is the
// * FIRST live round-start render at the wide fly-over pose (new render-target state /
// * draw calls that pose exercises), which none of the pre-warm spans cover. beginRoundFlyover
// * arms this counter; while >0 we wrap the frame's composer.render() in a named
// * `render.roundStart` span so an F8 longframe that lands on those frames names the render
// * as the owner. Drains to 0 after N frames — zero cost (not even a perf.now pair) all game.
let _roundStartRenderFrames = 0;

/**
 * Arm the round-start render probe: time composer.render() as `render.roundStart` for the
 * next `frames` visual frames. Called by beginRoundFlyover so the window covers the first
 * live fly-over render(s) where the post-`carts-ready` freeze is suspected to live.
 * @param {number} [frames]
 */
export function armRoundStartRenderProbe(frames = 8) {
  _roundStartRenderFrames = Math.max(0, frames | 0);
}



/**
 * * Fetches a cart body's translation/rotation/linvel/angvel ONCE into the module
 * * visual-scratch cache. Called at the top of each per-cart sync iteration.
 *
 * @param {any} cart
 * @returns {void}
 */
function readBodyStateIntoVisScratch(cart) {
  const body = cart.body;
  const p = body.translation();
  _visPos.x = p.x;
  _visPos.y = p.y;
  _visPos.z = p.z;
  const r = body.rotation();
  _visRot.x = r.x;
  _visRot.y = r.y;
  _visRot.z = r.z;
  _visRot.w = r.w;
  const lv = body.linvel();
  _visLinvel.x = lv.x;
  _visLinvel.y = lv.y;
  _visLinvel.z = lv.z;
  const av = body.angvel();
  _visAngvel.x = av.x;
  _visAngvel.y = av.y;
  _visAngvel.z = av.z;
}

/**
 * * Writes an interpolated cart mesh pose from prev snapshot → current body using physics alpha.
 *
 * Reads pos/rot from the module visual-scratch cache (populated by the caller via
 * {@link readBodyStateIntoVisScratch}); avoids redundant Rapier getter allocations.
 *
 * @param {any} cart
 * @param {number} alpha
 * @param {number} visualOffset
 * @returns {{ bodyY: number }}
 */
function syncCartMeshFromPhysics(cart, alpha, visualOffset) {
  const p = _visPos;
  const r = _visRot;
  const prev = cart.prevPosition;
  const prevRot = cart.prevRotation;

  const ix = prev.x + (p.x - prev.x) * alpha;
  const iy = prev.y + (p.y - prev.y) * alpha;
  const iz = prev.z + (p.z - prev.z) * alpha;

  cart.mesh.position.set(ix, iy + visualOffset, iz);
  _interpPrevQuat.set(prevRot.x, prevRot.y, prevRot.z, prevRot.w);
  _interpCurrQuat.set(r.x, r.y, r.z, r.w);
  cart.mesh.quaternion.copy(_interpPrevQuat).slerp(_interpCurrQuat, alpha);

  return { bodyY: iy };
}

/**
 * @typedef {any} FrameVisualDeps
 * @property {() => Array<any>} getAllCarts
 * @property {() => number} getLocalSlotIndex
 * @property {() => Array<any>} getNetSlots
 * @property {() => boolean} isHost
 * @property {() => { phase: string, isSuddenDeath?: boolean, winnerSlotIndex?: number | string | null }} getRoundState
 * @property {() => number[]} getRoundScores
 * @property {any} CONFIG
 * @property {import("three").Vector3} netTargetPosScratch
 * @property {import("three").Vector3} cartLinvelScratch
 * @property {import("three").Vector3} cartAngvelScratch
 * @property {(mesh: import("three").Object3D, linvel: import("three").Vector3, dt: number, now: number, angvel?: import("three").Vector3) => void} updateCartVisuals
 * @property {(mesh: import("three").Object3D) => any} buildCartMaterialCache
 * @property {(slot: any | null | undefined) => number} colorHexForSlot
 * @property {() => boolean} isMuted
 * @property {() => number} getSfxVolume
 * @property {() => boolean} isMenuVisible
 * @property {() => { turn?: number }} getAxis
 * @property {any | null | undefined} hud
 * @property {any | null | undefined} leaderHum
 * @property {any} HUD
 * @property {() => string | null} getYouConnId
 * @property {(x: number, z: number) => number | null} [getFloorY] Arena height sampler for zone rings.
 * @property {() => void} updateResultsOverlay
 * @property {() => void} positionNameLabels
 * @property {import("three").Scene} labelScene
 * @property {import("three/examples/jsm/postprocessing/EffectComposer.js").EffectComposer} composer
 * @property {import("three").Scene} scene
 * @property {import("three").PerspectiveCamera} camera
 * @property {import("three/examples/jsm/renderers/CSS2DRenderer.js").CSS2DRenderer} labelRenderer
 * @property {HTMLCanvasElement} canvas
 * @property {() => { until: number, durationMs: number, strength: number }} [getKillFlash]
 * @property {() => { until: number, durationMs: number, strength: number, baseVignette: number | null, baseAberration: number | null }} [getImpactPulse]
 * @property {() => { until: number, blendUntil: number }} [getHitStop] KO hit-stop window (presentation-only pose freeze).
 * @property {() => import("three/examples/jsm/postprocessing/ShaderPass.js").ShaderPass | null} [getArcadePass]
 * @property {() => void} [onAutoQualityStepDown] Re-applies quality live after an auto-quality tier step.
 * @property {{ frames: number, last: number, canvas: HTMLCanvasElement | null, ctx: CanvasRenderingContext2D | null }} fpsState
 * @property {() => void} [updateTouchControlsVisibility]
 */

/**
 * Post-physics frame phase: sync meshes from bodies/net targets, run effects,
 * update HUD/overlays, and issue the render pass. Called after simulation substeps
 * so visuals reflect the latest authoritative (or predicted) cart poses.
 *
 * @param {FrameVisualDeps} deps Wiring from main — closures keep netcode/HUD local.
 * @param {{ now: number, dt: number, physicsAlpha?: number | null, spectatorTarget?: any,
 *   followSpectator?: (target: any, position: THREE.Vector3, rotation: THREE.Quaternion, dt: number, now: number) => void }} frameCtx
 */
export function updateVisualsAndEffects(deps, frameCtx) {
  const { now, dt, physicsAlpha } = frameCtx;
  const allCarts = deps.getAllCarts();
  const localSlotIndexThisFrame = deps.getLocalSlotIndex();
  const netSlotsForFrame = deps.getNetSlots();
  const roundState = deps.getRoundState();
  const inRunningPhase = roundState.phase === "running";
  const driver = inRunningPhase && !frameCtx.followSpectator ? allCarts?.[localSlotIndexThisFrame] : null;
  const driving = !!driver?.mesh?.visible && !driver.isShattering && !driver.respawnAtMs && !driver.isSuddenDeathSpectator;
  updateBillboardMatch(inRunningPhase, roundState.isSuddenDeath);

  // * PERF-CLASSIC-IGPU-1: four ?diag vis buckets. Ordinary play skips the now()
  // * pair. F8 loopRound.vis*MeanMs names which slice owns Classic's extra vis ms.
  timeLoopMs("visFxMs", () => {
    // * Session auto-quality: tiered step-down on sustained bad frame times (no localStorage).
    // * A step-down must be applied live (composer passes, pixel ratio, arena knobs) —
    // * the tier flip alone only affects per-frame readers.
    if (!deps.isMenuVisible?.()) {
      if (tickAutoQuality(dt, now, "game", settingsStore.getState().frameLimit)) {
        deps.onAutoQualityStepDown?.();
      }
    }

    const scatter = roundState.phase === "running"
      && prepareSpillPasses(allCarts, now, deps.CONFIG.cart.visualOffset) > 0;
    GroceryPool.update(dt, now, scatter);
    updateBasketVisuals(allCarts, dt, now, scatter);

    // * Living Cargo — sync cargo-bay fullness (the cart IS the scoreboard), post-spill
    // * restock, top-heavy fullness state, and cargo announcer moments from round scores.
    // * Context rides a module scratch object (house convention — no per-frame literal).
    _cargoCtx.localSlotIndex = localSlotIndexThisFrame;
    _cargoCtx.netSlots = netSlotsForFrame;
    _cargoCtx.roundPhase = roundState.phase;
    updateCargoLoad(allCarts, now, _cargoCtx);
    // A boss carries his own cargo in place of the generic groceries.
    const bossBay = getCupMatch()?.boss && allCarts?.[1]?.cargoBay;
    if (bossBay?.visible) bossBay.visible = false;

    // * The Living Store — host schedules/fires PA directives; every peer ticks expiry.
    updateDirectiveEngine(now);
    // * Directive countdown chip under the round timer (hides itself when none active).
    deps.HUD?.setHudDirective?.(getActiveDirective(), now);

    // * MODE-01 Blue Light Special — host scores the zone; the ring, the next-target ghost
    // * and the HUD chip all read the same scratch view in Solo and Friends.
    updateBlueLight(now, localSlotIndexThisFrame);
    _blueLightView = getBlueLightView();
    const rush = getCheckoutRush();
    const position = allCarts?.[localSlotIndexThisFrame]?.mesh?.position;
    if (rush) deps.HUD?.setHudCheckout?.(rush, localSlotIndexThisFrame, deps.camera, position, netSlotsForFrame);
    else deps.HUD?.setHudZone?.(_blueLightView, deps.camera, position);
    updateCheckoutVisuals(rush, deps.scene, localSlotIndexThisFrame, _reducedMotionQuery?.matches, deps.camera?.position);
    updateMatchTips(getCupMatch(), roundState, allCarts, localSlotIndexThisFrame, rush, dt, now);
    updateBlueLightVisuals(
      _blueLightView,
      deps.scene,
      now,
      deps.CONFIG.modes.blueLightSpecial.radiusM,
      deps.getFloorY,
      deps.camera?.position,
      driving,
    );
    updateStaffRefreshmentsRound(
      deps.scene,
      allCarts,
      roundState,
      _blueLightView,
      dt,
      _reducedMotionQuery?.matches,
    );
  });

  const usePhysicsInterp = physicsAlpha != null;
  const visualOffset = deps.CONFIG.cart.visualOffset;

  // * KO hit-stop: while active, every cart's rendered pose holds exactly where it is
  // * (physics, prediction, and reconciliation continue untouched underneath). Shatter
  // * VFX still animates — the victim exploding mid-freeze is the payoff. After the
  // * stop, local/host meshes blend back to the live physics pose over ~120ms; remote
  // * meshes self-recover through their existing per-frame lerp.
  const hitStop = deps.getHitStop ? deps.getHitStop() : null;
  const hitStopActive = Boolean(hitStop && inRunningPhase && now < hitStop.until);
  const hitStopBlending = Boolean(
    hitStop && inRunningPhase && !hitStopActive && now < hitStop.blendUntil,
  );

  // Sync render meshes from physics (or from net targets for remote non-host carts).
  const animateMotion = inRunningPhase && !_reducedMotionQuery?.matches && !settingsStore.getState().steadyCamera;
  timeLoopMs("visSyncMs", () => {
  const localSlotIndexForFrame = localSlotIndexThisFrame;
  if (!driving) resetCartSounds();
  let rollSpeed = 0;
  let turnLoad = 0;
  const intro = deps.camera?.userData?.cinematicState?.intro;
  for (let slotIndex = 0; slotIndex < allCarts.length; slotIndex += 1) {
    const c = allCarts[slotIndex];
    if (!c || !c.mesh) continue;

    // * Shatter & Explosion death VFX: while the shatter animation plays, mesh sync
    // * is skipped so the root pose freezes (parts + explosion animate independently
    // * via updateShatterEffect). The lifecycle is self-contained: it ends when its
    // * own animation completes or when respawn calls cleanupShatter — network-synced
    // * state (hasSpilled) never gates it. The root stays hidden until cleanup, so
    // * falling through after completion resumes pose sync invisibly.
    if (updateShatterEffect(c, dt, now, deps.camera)) {
      // eslint-disable-next-line no-continue
      continue;
    }

    // * Hit-stop freeze: skip every pose write (and dependent visuals) for this cart.
    if (hitStopActive) {
      // eslint-disable-next-line no-continue
      continue;
    }

    if (!deps.isHost() && slotIndex !== localSlotIndexForFrame) {
      // * Frame-rate independent decay: matches a 0.75 lerp at 60fps but stays
      // * consistent across other frame rates (no snapiness at low fps, no
      // * sluggishness at high fps).
      const netAlpha = 1 - Math.pow(1 - 0.75, dt * 60);
      if (c._netTargetPos) {
        deps.netTargetPosScratch.copy(c._netTargetPos);
        deps.netTargetPosScratch.y += deps.CONFIG.cart.visualOffset;
        c.mesh.position.lerp(deps.netTargetPosScratch, netAlpha);
      }
      if (c._netTargetQuat) c.mesh.quaternion.slerp(c._netTargetQuat, netAlpha);
      const held = intro && applyIntroCartPose(intro, c, c.mesh.position, c.mesh.quaternion);
      // * Pose write dirties this root; force=false still propagates to children.
      c.mesh.updateMatrixWorld(false);
      // * Remote carts: linvel + angvel from the last host snapshot cache — no Rapier
      // * getter allocs on the present path (local/host still uses readBodyStateIntoVisScratch).
      const lv = c._lastNetLinvel || { x: 0, y: 0, z: 0 };
      deps.cartLinvelScratch.set(lv.x || 0, lv.y || 0, lv.z || 0);
      const av = c._lastNetAngvel || { x: 0, y: 0, z: 0 };
      deps.cartAngvelScratch.set(av.x || 0, av.y || 0, av.z || 0);
      if (inRunningPhase && c.mesh.visible) sampleRamApproach(slotIndex, c.mesh.position, deps.cartLinvelScratch, now);
      deps.updateCartVisuals(c.mesh, deps.cartLinvelScratch, dt, now, deps.cartAngvelScratch);
      if (animateMotion && c.mesh.visible) sampleCartMotion(c, deps.cartLinvelScratch, dt, now);
      if (c.contactShadow) {
        if (!c.mesh.visible || c.isSuddenDeathSpectator) {
          c.contactShadow.visible = false;
        } else {
          const bodyY = !held && c._netTargetPos
            ? c._netTargetPos.y
            : c.mesh.position.y - deps.CONFIG.cart.visualOffset;
          ContactShadows.updateCartContactShadow(c.contactShadow, {
            x: c.mesh.position.x,
            z: c.mesh.position.z,
            yaw: ContactShadows.yawFromQuaternion(c.mesh.quaternion),
            heightAboveFloor: bodyY - ContactShadows.getFloorY(),
          });
        }
      }
      // eslint-disable-next-line no-continue
      continue;
    }

    // * Local / host cart: fetch all four getters ONCE into the visual scratch; the
    // * cached values feed mesh sync and updateCartVisuals — no redundant Rapier allocations per frame.
    if (!c.body) continue;
    readBodyStateIntoVisScratch(c);
    if (inRunningPhase && slotIndex === localSlotIndexForFrame && !deps.isHost()) {
      rememberGuestApproach(_visPos, _visLinvel, now);
    }
    let bodyY = _visPos.y;
    const lift = visualOffset + (c.bossLift ?? 0);
    if (slotIndex === localSlotIndexForFrame && c._displayReady) {
      // The chase camera already used this pose, including hit-stop recovery.
      c.mesh.position.copy(c._displayPos);
      c.mesh.quaternion.copy(c._displayQuat);
      bodyY = c._displayPos.y - visualOffset;
      // A spinout turns the cart only. The camera keeps its heading.
      if (c.bossLean) c.mesh.quaternion.multiply(c.bossLean);
    } else {
      if (hitStopBlending) {
        _hitStopPos.copy(c.mesh.position);
        _hitStopQuat.copy(c.mesh.quaternion);
      }
      if (usePhysicsInterp && c.prevPosition && c.prevRotation) {
        bodyY = syncCartMeshFromPhysics(c, physicsAlpha, lift).bodyY;
      } else {
        c.mesh.position.set(_visPos.x, _visPos.y + lift, _visPos.z);
        c.mesh.quaternion.set(_visRot.x, _visRot.y, _visRot.z, _visRot.w);
      }
      if (c.bossLean) c.mesh.quaternion.multiply(c.bossLean);
      if (hitStopBlending) {
        const blendAlpha = 1 - Math.pow(0.25, dt * 60);
        _hitStopPos.lerp(c.mesh.position, blendAlpha);
        c.mesh.position.copy(_hitStopPos);
        _hitStopQuat.slerp(c.mesh.quaternion, blendAlpha);
        c.mesh.quaternion.copy(_hitStopQuat);
      }
      if (intro && applyIntroCartPose(intro, c, c.mesh.position, c.mesh.quaternion)) {
        bodyY = c.mesh.position.y - visualOffset;
      }
    }
    // * Pose write dirties this root; force=false still propagates to children.
    c.mesh.updateMatrixWorld(false);
    deps.cartLinvelScratch.set(_visLinvel.x, _visLinvel.y, _visLinvel.z);
    deps.cartAngvelScratch.set(_visAngvel.x, _visAngvel.y, _visAngvel.z);
    if (inRunningPhase && c.mesh.visible) sampleRamApproach(slotIndex, c.mesh.position, deps.cartLinvelScratch, now);
    deps.updateCartVisuals(c.mesh, deps.cartLinvelScratch, dt, now, deps.cartAngvelScratch);
    if (animateMotion && c.mesh.visible) sampleCartMotion(c, deps.cartLinvelScratch, dt, now);
    if (driving && c === driver) {
      rollSpeed = wheelFeedback(c, deps.cartLinvelScratch, now, wheelFootprint);
      turnLoad = Math.abs(_visAngvel.y) * rollSpeed;
      const load = getCheckoutRush()?.slots[slotIndex]?.load ?? cargoFillLevelFor(c.lifeCargoPoints);
      // Rear contact is independent of the optional wet particle effect.
      const wetWheels = rollSpeed > 0 && getCurrentLevelId() === "rooftop";
      updateCartSounds(c, deps.cartLinvelScratch, _visAngvel.y, getLastForwardAxis(), load, wheelFootprint, now, wetWheels);
    }
    if (c.contactShadow) {
      if (!c.mesh.visible || c.isSuddenDeathSpectator) {
        c.contactShadow.visible = false;
      } else {
        ContactShadows.updateCartContactShadow(c.contactShadow, {
          x: c.mesh.position.x,
          z: c.mesh.position.z,
          yaw: ContactShadows.yawFromQuaternion(c.mesh.quaternion),
          heightAboveFloor: bodyY - ContactShadows.getFloorY(),
        });
      }
    }
  }

  if (!hitStopActive || !driving) updateWheelRoll(rollSpeed, turnLoad, driving ? (driver.comboTier ?? 0) : null);
  updateFlyby(driving ? localSlotIndexForFrame : -1, now, deps.camera);
  if (missedBoost(allCarts[localSlotIndexForFrame], now, inRunningPhase && !frameCtx.followSpectator)) playBoostBleed();
  if (inRunningPhase && !hitStopActive) {
    for (let i = 0; i < allCarts.length; i++) shoveHaze(allCarts[i], i, now);
  }

  // Place the trails after local and guest meshes reach their rendered pose.
  if (inRunningPhase) Effects.tickRamBoostStreakSpawners(allCarts, now, dt);
  Effects.updateRamBoostStreaks(now, inRunningPhase);

  // Read the final mesh once. Hosts interpolate physics, guests smooth network
  // targets. Both hold their view during hit-stop and use the same recovery as the mesh.
  const watched = frameCtx.spectatorTarget;
  if (watched?.mesh && !hitStopActive) {
    _spectatorPosition.copy(watched.mesh.position);
    _spectatorPosition.y -= visualOffset;
    frameCtx.followSpectator(watched, _spectatorPosition, watched.mesh.quaternion, dt, now);
  }

  if (inRunningPhase) updateRamRise(localSlotIndexForFrame, now);
  const listener = allCarts?.[localSlotIndexForFrame];
  const view = deps.camera?.userData;
  updateFallAudio(
    inRunningPhase && listener && !frameCtx.followSpectator && !listener.isSuddenDeathSpectator ? view?.followState : null,
    Boolean(view?.deathState || listener?.isShattering || listener?.respawnAtMs),
    deps.CONFIG.fall?.yThreshold,
  );
  if (inRunningPhase && deps.isHost()) replayRecorder.sample(allCarts, performance.now());

  // * Water-death FX (Sundial Station): entry splashes on waterline crossings + live
  // * splash/detonation animations. Instant no-op on levels without a water plane.
  // * Yield under frame pressure — particles keep last pose for a frame.
  if (frameBudgetAllow("water_fx", now)) {
    updateWaterDeathFx(allCarts, now, dt);
  }
  updateKoHitmarkers(now, dt, deps.scene, allCarts);
  getWebGpuUltraFx()?.updateCartRaveUltraFx(allCarts, now, dt);

  // Leader glow: neon cart color at rest, brief white emissive flash at pulse peak.
  {
    let leaderSlot = -1;
    let leaderScore = 0;
    let isTied = false;
    if (roundState.phase === "running") {
      const scores = deps.getRoundScores();
      for (let i = 0; i < 4; i += 1) {
        const s = Number(scores[i] || 0);
        if (s > leaderScore) { leaderScore = s; leaderSlot = i; isTied = false; }
        else if (s === leaderScore && s > 0) { isTied = true; }
      }
      if (isTied) leaderSlot = -1;
    }

    // * Arena fixtures (spindle/spots/lasers) pick up the sole leader's cart color.
    if (leaderSlot >= 0) {
      setArenaReactiveLeaderHex(deps.colorHexForSlot(netSlotsForFrame[leaderSlot]));
    } else {
      setArenaReactiveLeaderHex(null);
    }

    // * Sudden Death world reaction — ambient fixture cycle hue-shifts red while the
    // * 1v1 plays out (broadcast SD state, so every client's arena reacts together).
    setArenaSuddenDeathMode(roundState.phase === "running" && roundState.isSuddenDeath === true);

    const leaderHum = deps.leaderHum;
    if (!deps.isMenuVisible() && roundState.phase === "running" && leaderSlot >= 0 && allCarts[leaderSlot]) {
      leaderHum?.setLeader?.(leaderSlot, getCheckoutRush());
      leaderHum?.updatePositionFromCart?.(allCarts[leaderSlot]);
    } else {
      leaderHum?.setLeader?.(null);
    }

    const glowPulse = (Math.sin(now * 0.001 * Math.PI * 2 * 1.0) + 1) / 2;
    // * 0.85 → 0.66 with the ACES restore — the white-mix leader peak read "super
    // * bright" on every arena (07-17 run 2). Pulse shape unchanged.
    const glowIntensity = (0.375 + glowPulse * 1.125) * 0.66;
    // * Quantize leader pulse so dirty-gating still refreshes ~12×/s (smooth enough).
    const glowPulseQ = Math.round(glowPulse * 12);
    const chargeCfg = deps.CONFIG?.cart?.ramBoost?.boostCharge;
    const chargeTimeMs = getEffectiveBoostChargeTimeMs(chargeCfg?.boostChargeTimeMs || 1500);
    const chargeEnabled = chargeCfg?.enabled !== false;
    const cup = getCupMatch();
    const traits = cup ? getCupTraits() : null;
    for (let i = 0; i < allCarts.length; i += 1) {
      const cart = allCarts[i];
      if (!cart || !cart.mesh) continue;
      const isLeader = i === leaderSlot;
      const themeId = cart.cartThemeId ?? "rave";
      const slotHex = netSlotsForFrame[i]?.cupPaint ?? deps.colorHexForSlot(netSlotsForFrame[i]);
      const cache = cart._materialCache || (cart._materialCache = deps.buildCartMaterialCache(cart.mesh));
      const mimic = updateCupActor(cart, netSlotsForFrame[i], i, roundState, traits,
        cup?.retry, now, dt, !!_reducedMotionQuery?.matches);
      updateCartFace(cart, now, inRunningPhase, mimic ? allCarts[localSlotIndexThisFrame] : cart);

      // * Priority: active nitro burst > charge buildup > leader pulse > idle tint.
      // * Charge telegraph is host-visible for any cart with isChargingBoost (solo = all humans).
      // * Dirty-gate: idle carts keep a static tint — rewriting emissives 60×/s was free heat.
      if (roundState.phase === "running" && cart.ramBoostActiveUntilMs > now) {
        // * Run-6: 1.2–1.6× pushed bright neons past the ACES shoulder into white —
        // * lower peak keeps the pulse reading as the cart's own color.
        const boostPulse = 1.1 + 0.25 * Math.sin(now * 0.02);
        const boostPulseQ = Math.round(boostPulse * 20);
        const key = `B|${themeId}|${slotHex}|${boostPulseQ}`;
        if (cart._themeGlowKey !== key) {
          cart._themeGlowKey = key;
          applyThemeColorToCache(cache, themeId, slotHex, boostPulse);
        }
      } else if (
        chargeEnabled
        && roundState.phase === "running"
        && cart.isChargingBoost
      ) {
        const charge01 = boostChargeProgress01(
          true,
          cart.boostChargeStartedAtMs ?? now,
          now,
          chargeTimeMs,
        );
        if (i === localSlotIndexThisFrame && cart.chargeUpSfxId != null) {
          const step = Math.round(charge01 * 15);
          if (cart._pitchStep !== step || cart._pitchId !== cart.chargeUpSfxId) {
            cart._pitchId = cart.chargeUpSfxId;
            cart._pitchStep = step;
            setSfxRate("chargeUp", cart.chargeUpSfxId, 0.85 + 0.4 * step / 15);
          }
        }
        const chargeQ = Math.round(charge01 * 24);
        const key = `C|${themeId}|${slotHex}|${chargeQ}`;
        if (cart._themeGlowKey !== key) {
          cart._themeGlowKey = key;
          applyThemeChargeGlow(cache, themeId, slotHex, charge01, now, chargeCfg);
        }
      } else if (isLeader) {
        const key = `L|${themeId}|${slotHex}|${glowPulseQ}`;
        if (cart._themeGlowKey !== key) {
          cart._themeGlowKey = key;
          applyThemeLeaderGlow(cache, themeId, slotHex, glowPulse, glowIntensity);
        }
      } else {
        const key = `I|${themeId}|${slotHex}`;
        if (cart._themeGlowKey !== key) {
          cart._themeGlowKey = key;
          applyThemeColorToCache(cache, themeId, slotHex);
        }
      }
    }
  }
  });

  timeLoopMs("visHudMs", () => {
  deps.HUD.update({
    youConnId: deps.getYouConnId(),
    netSlots: netSlotsForFrame,
    allCarts,
    roundState,
    menuVisible: deps.isMenuVisible(),
  });
  // * Decay directional hit vignette (armed by triggerLocalHitTaken on rams).
  deps.HUD.tickHitDirection?.(now);
  deps.updateTouchControlsVisibility?.();
  if (roundState.phase === "podium" || lastResultsOverlayPhase === "podium") {
    deps.updateResultsOverlay();
  }
  lastResultsOverlayPhase = roundState.phase;
  // The final receipt is relative to the camera, including its stage pose.
  updateCinematicImpacts(deps.scene, deps.camera, now, roundState.phase);
  // * Nametags: skip a frame under load (positions stay; one-frame lag is invisible).
  if (frameBudgetAllow("labels", now)) {
    deps.positionNameLabels();
  }

  if (frameBudgetAllow("ambient", now)) {
    Effects.updateAmbientParticles(dt, now);
  }
  });

  timeLoopMs("visRenderMs", () => {
  // * Low tier: every creative pass is disabled, so the composer would only burn two
  // * full-screen passes (render-to-RT + OutputPass copy). Render direct instead —
  // * renderer.toneMapping/outputColorSpace apply natively on the canvas path.
  // * Latched flag (not live knobs): the path flip recompiles all scene programs,
  // * so main.js only flips it behind the quality-apply overlay after a warm-up.
  // * PERF-WARM: for the first N frames of a round (armed by beginRoundFlyover), time the
  // * render pass under a named span so a longframe on the fly-over entry frame attributes
  // * the freeze to `render.roundStart` instead of the usual "unknown|window". The common
  // * path (counter drained) stays the bare, closure-free render() it always was — the
  // * probe branch allocates a closure only for those first N frames, never during play.
  // * PERF-RENDERINFO-1: once-per-frame render-info reset at the visual seam, immediately
  // * before the first pass of the render chain. With info.autoReset = false (setRendererRef
  // * in scene.js) info.render.{calls,triangles} accumulate across every pass of the frame
  // * and reset here at the next frame, so an F8 read mid-frame sees a whole frame's cost.
  resetRendererInfoFrame();
  // Draw only the intact podium copies. Keep live meshes and contact shadows
  // in their original state for the next simulation tick or rematch.
  const offStage = deps.camera.userData?.cinematicState?.onStage ? [] : null;
  if (offStage) {
    for (const cart of allCarts) {
      if (cart?.mesh?.visible) offStage.push(cart.mesh);
      if (cart?.contactShadow?.visible) offStage.push(cart.contactShadow);
      const blast = cart?._shatterState?.explosion?.group;
      if (blast?.visible) offStage.push(blast);
      for (const part of cart?._shatterState?.parts ?? []) {
        if (part.mesh?.visible) offStage.push(part.mesh);
      }
    }
    for (const object of offStage) object.visible = false;
  }
  const listener = allCarts?.[localSlotIndexThisFrame];
  const hopDriver = listener?.humanDriver && inRunningPhase && !frameCtx.followSpectator
    && !listener.respawnAtMs && !listener.isShattering && !listener.isSuddenDeathSpectator ? listener : null;
  updateBoostReady(hopDriver, now, getEffectiveBoostChargeTimeMs(deps.CONFIG.cart?.ramBoost?.boostCharge?.boostChargeTimeMs ?? 1500));
  stepSurfaceFx(
    now,
    inRunningPhase && !_reducedMotionQuery?.matches && !settingsStore.getState().steadyCamera,
    deps.camera,
  );
  const restoreMotion = poseCartMotion(allCarts, now, animateMotion);
  const restoreHop = poseHop(hopDriver, now, _reducedMotionQuery?.matches);
  const restoreEvents = poseRoundEvents(roundState, allCarts, netSlotsForFrame, deps.colorHexForSlot,
    now, _reducedMotionQuery?.matches, localSlotIndexThisFrame, deps.camera.userData?.followState?.transition);
  try {
    stepContactFx(dt, _reducedMotionQuery?.matches);
    if (roundState.phase === "running") {
      beginCartSilhouettes(deps.camera, deps.scene, allCarts, netSlotsForFrame, deps.colorHexForSlot);
    }
    driveMotionBlur(deps.composer, deps.camera, allCarts, {
      now, running: inRunningPhase && !hitStopActive, pulse: deps.getImpactPulse?.(),
    });
    if (_roundStartRenderFrames > 0) {
      _roundStartRenderFrames -= 1;
      mark("render.roundStart", () => {
        if (isComposerBypassActive()) {
          deps.composer.renderer.render(deps.scene, deps.camera);
        } else {
          deps.composer.render();
        }
      });
    } else if (isComposerBypassActive()) {
      deps.composer.renderer.render(deps.scene, deps.camera);
    } else {
      deps.composer.render();
    }
    // * Sample the WebGL buffer before the browser composites and clears it.
    updateRespawnView(deps.camera, deps.canvas, now, roundState.phase === "running",
      _reducedMotionQuery?.matches, allCarts[localSlotIndexThisFrame]?.respawnAtMs);
    tickBlackFrameMonitor();
    deps.labelRenderer.render(deps.labelScene, deps.camera);
  } finally {
    restoreEvents?.();
    restoreHop?.();
    restoreMotion?.();
    endCartSilhouettes();
    if (offStage) for (const object of offStage) object.visible = true;
  }
  });

  // * FPS meter — always on in dev, a Settings choice for players.
  const fpsState = import.meta.env.DEV || settingsStore.getState().showFps ? deps.fpsState : null;
  if (deps.fpsState?.canvas) deps.fpsState.canvas.hidden = !fpsState;
  if (fpsState) {
    fpsState.frames += 1;
  }
  const fpsNow = performance.now();
  if (fpsState && fpsNow - fpsState.last >= 500) {
    const fpsVal = Math.round((fpsState.frames * 1000) / (fpsNow - fpsState.last));
    if (!fpsState.canvas) {
      fpsState.canvas = document.createElement("canvas");
      fpsState.canvas.id = "cr-fps-canvas";
      fpsState.canvas.className = "cr-fps-canvas";
      fpsState.canvas.width = 180;
      fpsState.canvas.height = 48;
      document.body.appendChild(fpsState.canvas);
      fpsState.ctx = fpsState.canvas.getContext("2d");
      fpsState.ctx.scale(2, 2);
    }
    fpsState.ctx.clearRect(0, 0, 90, 24);
    if (!deps.isMenuVisible()) {
      fpsState.ctx.font = "700 14px 'Space Mono', monospace";
      fpsState.ctx.fillStyle = "rgba(255,255,255,0.8)";
      fpsState.ctx.textAlign = "right";
      fpsState.ctx.fillText(fpsVal + " FPS", 86, 16);
    }
    fpsState.frames = 0;
    fpsState.last = fpsNow;
  }

  if (deps.canvas.style.transform) deps.canvas.style.transform = "";

  // * Arcade-pass event juice — uniform writes only; shader early-outs when idle.
  const arcadePass = deps.getArcadePass?.();
  const arcadeOn = Boolean(arcadePass?.enabled && arcadePass.uniforms);
  const juiceNow = performance.now();
  const juiceRunning = roundState.phase === "running" && !_reducedMotionQuery?.matches
    && settingsStore.getState().impactFlashesEnabled !== false;

  // * Kill-confirm flash + expanding shockwave (uFlash strength, uShock 0→1 expand).
  const killFlash = deps.getKillFlash?.();
  if (killFlash && arcadePass?.uniforms?.uFlash) {
    const active = arcadeOn && juiceRunning && juiceNow < killFlash.until;
    if (active) {
      const remain = (killFlash.until - juiceNow) / killFlash.durationMs;
      arcadePass.uniforms.uFlash.value = killFlash.strength * remain;
      if (arcadePass.uniforms.uShock) arcadePass.uniforms.uShock.value = 1 - remain;
    } else {
      arcadePass.uniforms.uFlash.value = 0;
      if (arcadePass.uniforms.uShock) arcadePass.uniforms.uShock.value = 0;
    }
  }

  // * Impact pulse — vignette/aberration kick + mini cyan shock on hard local hits.
  // * Baselines captured at trigger time (main.js triggerImpactPulse); restore exactly
  // * so live Tweakpane/config tweaks are never overwritten between pulses.
  const pulse = deps.getImpactPulse?.();
  if (pulse && arcadePass?.uniforms) {
    const pulseActive = arcadeOn && juiceRunning && juiceNow < pulse.until;
    if (pulseActive && pulse.baseVignette != null && pulse.baseAberration != null) {
      const t = (pulse.until - juiceNow) / pulse.durationMs;
      arcadePass.uniforms.uVignette.value = pulse.baseVignette + pulse.strength * 0.55 * t;
      arcadePass.uniforms.uAberration.value = pulse.baseAberration + pulse.strength * 0.011 * t;
    } else if (!pulseActive && pulse.baseVignette != null && pulse.baseAberration != null) {
      arcadePass.uniforms.uVignette.value = pulse.baseVignette;
      arcadePass.uniforms.uAberration.value = pulse.baseAberration;
      pulse.baseVignette = null;
      pulse.baseAberration = null;
    }
    if (arcadePass.uniforms.uHitStrength) {
      if (pulseActive) {
        const remain = (pulse.until - juiceNow) / pulse.durationMs;
        // * Weaker than KO flash so chained rams don't read as kill-confirms.
        arcadePass.uniforms.uHitStrength.value = Math.min(pulse.strength, 1.2) * remain * 0.48;
        if (arcadePass.uniforms.uHitShock) arcadePass.uniforms.uHitShock.value = 1 - remain;
      } else {
        arcadePass.uniforms.uHitStrength.value = 0;
        if (arcadePass.uniforms.uHitShock) arcadePass.uniforms.uHitShock.value = 0;
      }
    }
  }

  // * Sudden Death edge heat (smoothed; post-FX gated). Nitro juice is world-space trails.
  if (arcadePass?.uniforms?.uSuddenDeath) {
    const sdTarget = arcadeOn && juiceRunning && roundState.isSuddenDeath === true ? 1 : 0;
    // * dt is seconds; ~6–8 Hz ease feels snappy without a hard pop.
    const k = Math.min(1, Math.max(0, dt) * 7);
    _arcadeSuddenDeathSmoothed += (sdTarget - _arcadeSuddenDeathSmoothed) * k;
    if (_arcadeSuddenDeathSmoothed < 0.001) _arcadeSuddenDeathSmoothed = 0;
    arcadePass.uniforms.uSuddenDeath.value = _arcadeSuddenDeathSmoothed;
  }

  if (frameBudgetAllow("trash", now)) {
    Effects.updateTrashParticles(dt);
  }
}
