import { startRamBoost } from "../physics/boost.js";
import { spawnRamBoostIgnitionBurst } from "../effects/ramBoostStreaks.js";
import { kickCamera, punchBoostCamera } from "../camera.js";
import { replayRecorder } from "../effects/replayTape.js";
// cartOrchestration.js — cart spawn/teardown, labels, boost/hop/ram, NPC, juice/FX (MAIN-1 Lever E)
// Mechanical extract from main(); charge SFX + destroySessionCarts stay on teardown/bridge paths.

import { noteSpill } from "../scoring/combatFeedback.js";
import { getCheckoutRush } from "../modes/checkoutRound.js";
import { getBlueLightView } from "../modes/blueLightSpecial.js";
import { clearGaryFight, getGaryFight, prepareGary } from "../modes/garyRound.js";
import { showOffHop } from "../progression/cupRivals.js";
import { getCupMatch } from "../progression/shiftCups.js";
import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { RAPIER, isRapierExclusive } from "../physics/rapierInstance.js";
import * as Simulation from "../simulation.js";
import * as Entities from "../entities.js";
import * as Netcode from "../netcode.js";
import * as GameState from "../stores/gameStore.js";
import * as HUD from "../hud.js";
import * as Input from "../input.js";
import * as AudioManager from "../audioManager.js";
import * as ArenaAmbience from "../ambience/arenaAmbience.js";
import * as SfxSynth from "../sfxSynth.js";
import { showKoImpact } from "../effects/cinematicImpacts.js";
import { CONFIG, MSG, CART_COLORS } from "../config.js";
import { getCurrentLevelId } from "../levels/levelManager.js";
import { hapticPulse } from "../haptics.js";
import { sideWeightsFromCartBasis } from "../utils/edgeDanger.js";
import { animateCartBoostPulse, animateCartImpactSquash } from "../animations.js";
import { flashBoostActivate } from "../touchControls.js";
import { spawnKoWorldHitmarker } from "../effects/koHitmarkerFx.js";
import { showArenaPulse } from "../effects/koPulse.js";
import { announceBillboardKo } from "../effects/billboard.js";
import { getArenaKoPresentationProfile, triggerArenaKoFlash } from "../levels/arenaReactiveLights.js";
import { getNpcPersonality, PERSONALITY_META } from "../npcNames.js";
import { cargoFillLevelFor, cargoTierFor } from "../cargoLoad.js";
import {
  resolveCartPatternForSlot,
  resolveCartSunglassesStyleForSlot,
  resolveCartBasketForSlot,
  resolveCartThemeForSlot,
} from "../carts/customization.js";
import { isGlbBasket } from "../../shared/baskets.js";
import { syncThemedBasketOnCart } from "../effects/basketVisuals.js";
// * BUNDLE-1 Lever E: the three slot-identity helpers moved to the leaf module
// * cartIdentity.js so main.js can import them WITHOUT pulling this module's heavy
// * graph (simulation/entities/hud/effects) onto the eager side of the gameBoot split.
// * Other consumers (gameBoot, roundLifecycle) import them from cartIdentity.js directly —
// * no re-export here, so there is exactly one definition site.
import { displayColorHexForSlot, displayCssColorForSlot } from "./cartIdentity.js";
import { isFoilPattern } from "../carts/cartPatternConfig.js";
import { applyCartPattern } from "../carts/cartPatterns.js";
import { setEmissiveTrimMul } from "../carts/cartRaveGltf.js";
import { getCartTheme } from "../carts/cartThemeConfig.js";
import {
  applyThemeColorToCache,
  buildCartThemeMaterialCache,
} from "../carts/cartThemes.js";
import { svgIcon } from "../ui/icons.js";
import {
  getActiveAiDifficulty,
  getBoostAlignmentAngleDeg,
  getEdgeSaveHopChance,
  getHopAlignmentDotMin,
  isHardTactics,
  getDifficultyMods,
  resolveNpcBoostMode,
  rollNpcChance,
} from "../aiDifficulty.js";
import { resolveNpcHumanBoostCommit } from "../utils/soloRubberband.js";
import { clearNpcCartCache } from "../gameLoop.js";
import {
  getLastSuccessfulHelloGen,
  resetSessionCartBootstrap,
} from "../bootstrap.js";
import { clamp } from "../utils.js";
import { createCart } from "../entities.js";
import { getRoundClockNowMs } from "../roundClock.js";
import {
  creditLocalSpillCause,
  resolveRecentRammer,
  shouldCreditLocalSpill,
} from "../scoring/spillCredit.js";

/** Escapes player-provided text for the innerHTML-based nametag markup. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

/**
 * Builds nametag inner markup: personality icon for NPCs, host antenna, leader crown,
 * cargo chip. Personality meta comes from PERSONALITY_META (npcNames.js).
 *
 * @param {string} name
 * @param {{ icon: string, color: string, label: string } | null} meta
 * @param {"intro" | "normal"} mode
 * @param {boolean} isHost
 * @param {boolean} [isLeader]
 * @param {{ tier: "stripped" | "stocked" | "boss", fill: number } | null} [cargoChip]
 * @returns {string}
 */
function nametagHtml(name, meta, mode, isHost, isLeader = false, cargoChip = null) {
  const hostGlyph = isHost
    ? `<span style="opacity:.85;margin-right:5px;">${svgIcon("host", { label: "Host" })}</span>`
    : "";
  const crown = isLeader
    ? `<span class="cart-nametag-crown">${svgIcon("crown", { label: "Leader" })}</span>`
    : "";
  const cargo = cargoChip
    ? `<span class="cart-nametag-cargo" data-cargo="${cargoChip.tier}" data-fill="${cargoChip.fill | 0}" aria-label="Cargo ${cargoChip.fill | 0} of 3"><i></i><i></i><i></i></span>`
    : "";
  if (!meta) return `${hostGlyph}${escapeHtml(name)}${crown}${cargo}`;
  const icon = `<span style="color:${meta.color};margin-right:6px;">${svgIcon(meta.icon, { label: meta.label })}</span>`;
  if (mode === "intro") {
    return `${icon}<span style="color:${meta.color};">${meta.label}</span>${crown}${cargo}`;
  }
  return `${icon}${escapeHtml(name)}${crown}${cargo}`;
}

/** Caches per-cart materials so recoloring doesn't traverse the mesh every update. */
export function buildCartMaterialCache(cartMesh) {
  return buildCartThemeMaterialCache(cartMesh);
}

function testDriveSpawnForSlot(_slotIndex, config) {
  const y = config.cart.size.y / 2 + (config.cart.collider?.localYOffset ?? 0.13) + 0.05;
  return { x: 0, y, z: 0 };
}

const _npcChargeFwd = new THREE.Vector3();
const _npcChargeRight = new THREE.Vector3();

/**
 * Returns a conservative target point for the dangerous opening of an NPC boost.
 * The cart keeps steering after this point, but six metres was too short to stop an
 * escape/recovery boost from entering a death rim before the AI could turn back.
 */
function npcBoostRunwayEndpoint(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-6) return null;
  // * About 0.7 s at boosted top speed: long enough to cover the launch danger,
  // * short enough that an inward attack on the 26.4 m Classic floor remains valid.
  const runwayM = Math.max(12, Math.min(20, CONFIG.cart.ramBoost.boostedMaxSpeed * 0.7));
  const runDistance = Math.max(distance, runwayM);
  return {
    x: from.x + (dx / distance) * runDistance,
    z: from.z + (dz / distance) * runDistance,
  };
}

function npcBoostPathIsUnsafe(from, to) {
  const runwayEnd = npcBoostRunwayEndpoint(from, to);
  if (!runwayEnd) return true;
  if (Simulation.findBlockingSquareHole(from.x, from.z, runwayEnd.x, runwayEnd.z, 0.6)) return true;

  if (CONFIG.record.centerHole?.enabled !== false) {
    const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
    const minClear = holeLip + 1.5;
    const abX = runwayEnd.x - from.x;
    const abZ = runwayEnd.z - from.z;
    const abLenSq = abX * abX + abZ * abZ;
    if (abLenSq > 1e-8) {
      const t = clamp((-from.x * abX - from.z * abZ) / abLenSq, 0, 1);
      if (Math.hypot(from.x + t * abX, from.z + t * abZ) < minClear) return true;
    } else if (Math.hypot(from.x, from.z) < minClear) {
      return true;
    }
  }

  return Boolean(
    Simulation.boostSegmentExitsClassicDisc?.(from.x, from.z, runwayEnd.x, runwayEnd.z, 1.25)
    || Simulation.boostSegmentExitsOctagon?.(from.x, from.z, runwayEnd.x, runwayEnd.z, 1.25)
    || Simulation.boostSegmentExitsSquareArena?.(from.x, from.z, runwayEnd.x, runwayEnd.z, from.y ?? 0, 1.5)
    || Simulation.boostSegmentExitsBackrooms?.(from.x, from.z, runwayEnd.x, runwayEnd.z, 1.5),
  );
}

function npcChargeTarget(npc, carts) {
  const targetIndex = npc.npcBoostChargeTargetSlotIndex;
  return Number.isInteger(targetIndex) ? carts?.[targetIndex] ?? null : null;
}

const NPC_TARGET_MAX_VERTICAL_DELTA_M = 2.0;

function npcChargeTargetIsLiveOnFloor(target, npcY = null) {
  if (!target?.body || target.respawnAtMs != null || target.isSuddenDeathSpectator) return false;
  const tp = target.body.translation();
  if (tp.y < CONFIG.fall.yThreshold) return false;
  if (Simulation.isOnSpawnBooth(tp)) return false;
  if (npcY != null && Math.abs(tp.y - npcY) > NPC_TARGET_MAX_VERTICAL_DELTA_M) return false;
  return true;
}

function canContinueNpcChargedAttack(npc, carts) {
  if (!npc?.body) return false;
  const p = npc.body.translation();
  const target = npcChargeTarget(npc, carts);
  if (!npcChargeTargetIsLiveOnFloor(target, p.y)) return false;
  const op = target.body.translation();
  const dist = Math.hypot(op.x - p.x, op.z - p.z);
  const ncfg = CONFIG.cart.ramBoost.npc;
  if (dist < ncfg.minTargetDistance || dist > ncfg.maxTargetDistance) return false;
  if (Simulation.getEdgeVictimBias(p.x, p.z) >= (ncfg.finisherEdgeBiasMin ?? 0.35)) return false;
  return !npcBoostPathIsUnsafe(p, op);
}

function npcAbortBurstIsAllowed(npc, carts) {
  if (!npc?.body) return false;
  const p = npc.body.translation();
  if (!npcChargeTargetIsLiveOnFloor(npcChargeTarget(npc, carts), p.y)) return false;
  const ncfg = CONFIG.cart.ramBoost.npc;
  if (Simulation.getEdgeVictimBias(p.x, p.z) >= (ncfg.finisherEdgeBiasMin ?? 0.35)) return false;
  // * Burst impulse uses body yaw (`_forward`), not steer dir or last target XZ.
  const yaw = Simulation.yawFromQuaternion(npc.body.rotation());
  Simulation.setForwardRightFromYaw(yaw, _npcChargeFwd, _npcChargeRight);
  if (_npcChargeFwd.lengthSq() < 1e-8) return false;
  const headingEnd = { x: p.x + _npcChargeFwd.x, z: p.z + _npcChargeFwd.z };
  return !npcBoostPathIsUnsafe(p, headingEnd);
}

/**
 * Host NPC charge overlay for getAiAxis.
 * Keep holding while the locked target is still a legal ram; abort-burst only for a
 * live floor target whose cart-yaw runway is clear; otherwise hard-cancel.
 *
 * @param {any} npc
 * @param {any[]|null|undefined} carts
 * @returns {{ boostHeld: boolean, boostCancel?: boolean } | null}
 */
export function resolveNpcChargeHold(npc, carts) {
  if (!npc?.isChargingBoost || npc.npcBoostChargeTargetSlotIndex == null) return null;
  if (canContinueNpcChargedAttack(npc, carts)) return { boostHeld: true };
  if (npcAbortBurstIsAllowed(npc, carts)) return { boostHeld: false };
  return { boostHeld: false, boostCancel: true };
}

/**
 * Playback rate for the kill-confirm sting scaled by Rampage combo tier
 * (tier <= 1 -> 1.0, tier 2 -> 1.08, tier 3 -> 1.16, tier 4+ -> 1.25).
 * @param {number} [comboTier]
 * @returns {number}
 */
export function killConfirmRateForComboTier(comboTier = 1) {
  const tier = Math.max(1, Math.floor(Number(comboTier) || 1));
  if (tier <= 1) return 1.0;
  if (tier === 2) return 1.08;
  if (tier === 3) return 1.16;
  return 1.25;
}

/**
 * Cart spawn/teardown, name labels, boost/hop/ram, NPC opportunistic helpers, juice/FX.
 * Owns juice mutable state + nameLabels + allCarts; syncs allCartsRef via deps.
 * @param {any} deps
 */
/**
 * INPUT-COYOTE-1: Pure gate deciding whether a local hop is permitted via direct
 * ground contact or within the post-ledge Coyote Time grace window.
 *
 * Blocks double-hops / chain-hops (`hoppedSinceGrounded`) and rising mid-air presses (`vy > 0.5`).
 *
 * @param {{
 *   isGrounded: boolean,
 *   nowMs: number,
 *   lastGroundedAtMs: number,
 *   coyoteMs?: number,
 *   vy?: number,
 *   hoppedSinceGrounded?: boolean,
 * }} opts
 * @returns {boolean}
 */
export function canExecuteCoyoteHop(opts) {
  if (!opts) return false;
  if (opts.isGrounded) return true;
  const coyoteMs = Number(opts.coyoteMs ?? 0);
  if (!(coyoteMs > 0)) return false;
  if (opts.hoppedSinceGrounded) return false;
  if (!(opts.lastGroundedAtMs > 0)) return false;
  const vy = Number(opts.vy ?? 0);
  if (vy > 0.5) return false;
  const elapsed = opts.nowMs - opts.lastGroundedAtMs;
  return elapsed >= 0 && elapsed <= coyoteMs;
}

export function createCartOrchestration(deps) {
  const {
    scene,
    camera,
    getFxPass,
    getHud,
    ramBoostStreaks,
    getWorld,
    getAllCartsRef,
    setAllCartsRef,
    getPendingMidRoundJoinRespawnConnId,
    setPendingMidRoundJoinRespawnConnId,
    helloGate,
    sessionRefs,
    gameCtx,
    rewireSessionNetcodeRefs,
    drainPendingArenaRotation,
    getSpawnTrashBurstRef,
  } = deps;

  // * Kill-confirm white flash + radial shockwave on the arcade pass (uFlash / uShock).
  // * Slightly longer than a pure white pop so the expanding Shadertoy-style ring can read.
  const killFlash = { until: 0, durationMs: 200, strength: 0 };
  // * KO hit-stop — presentation-only: rendered cart poses + the follow camera hold for
  // * ~80ms while physics/prediction/reconciliation run untouched, then blend back over
  // * ~120ms (frameVisuals consumes this). Never touches dt or the physics accumulator.
  let nextRamFreeze = 0;
  const hitStop = { until: 0, blendUntil: 0 };
  // * Post-FX impact pulse — vignette/aberration kick when the local cart takes a big hit.
  // * Baselines are captured from the live uniforms at trigger time so the pulse never
  // * fights the dev Tweakpane or config changes; frameVisuals decays and restores them.
  const impactPulse = { until: 0, durationMs: 170, strength: 0, baseVignette: null, baseAberration: null };
  /** Round key (startedAtMs) whose first-blood KO has already been escalated. */
  let firstBloodRoundKey = null;
  /** Victim slot → local early-confirm time. Final fall still supplies the score float. */
  const earlyKoConfirmByVictim = new Map();

  /** Scratch for hit-direction → cart-local side mapping (no per-hit allocs). */
  const _hitDirFwd = new THREE.Vector3();
  const _hitDirRight = new THREE.Vector3();
  const _hitDirUp = new THREE.Vector3(0, 1, 0);
  const _hitDirQuat = new THREE.Quaternion();

  const ramBoostForwardXZ = new THREE.Vector3();
  const ramBoostToTargetXZ = new THREE.Vector3();
  const ramBoostRightXZ = new THREE.Vector3();

  /** @type {any} Reused Rapier ray for the hop grounded check (allocated on first hop). */
  let _hopGroundRay = null;
  /** Client-local hop input buffer deadline (performance.now() ms; 0 = inactive). */
  let hopBufferUntilMs = 0;
  /** Client-local Coyote Time state (INPUT-COYOTE-1): last grounded tick & post-hop lock. */
  let lastGroundedAtMs = 0;
  let hoppedSinceGrounded = false;

  function resetLocalHopForgiveness() {
    hopBufferUntilMs = 0;
    lastGroundedAtMs = 0;
    hoppedSinceGrounded = false;
  }

  // --- Floating name labels above carts ---
  const nameLabels = [];
  let allCarts = [];

  /** @type {{ renderer: import("three").WebGLRenderer, scene: import("three").Scene, camera: import("three").Camera } | null} */
  let slotsWarmupCtx = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let slotsWarmupTimer = null;

  // The renderer and scene survive a menu return. Only the queued work
  // belongs to the departing carts.
  function cancelSlotsMaterialWarmup() {
    if (slotsWarmupTimer !== null) clearTimeout(slotsWarmupTimer);
    slotsWarmupTimer = null;
  }

  function setSlotsWarmupCtx(ctx) {
    slotsWarmupCtx = ctx;
  }

  function scheduleSlotsMaterialWarmup() {
    if (!slotsWarmupCtx || slotsWarmupTimer !== null) return;
    slotsWarmupTimer = setTimeout(() => {
      slotsWarmupTimer = null;
      const ctx = slotsWarmupCtx;
      if (!ctx) return;
      ctx.renderer.compileAsync(ctx.scene, ctx.camera).catch(() => {});
    }, 0);
  }

  function localCartForConnId() {
    const carts = getAllCartsRef() || allCarts || [];
    const idx = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
    if (idx < 0) return null;
    return carts[idx] || null;
  }

  function teleportCartToSpawn(slotIndex) {
    const carts = getAllCartsRef() || allCarts;
    if (!carts || typeof slotIndex !== "number") return;
    const cart = carts[slotIndex];
    if (!cart?.body || !cart.spawn) return;
    if (cart === localCartForConnId()) resetLocalHopForgiveness();
    cart.body.setTranslation({ x: cart.spawn.x, y: cart.spawn.y + 1.0, z: cart.spawn.z }, true);
    cart.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (typeof cart.spawnYaw === "number") {
      const halfYaw = cart.spawnYaw / 2;
      cart.body.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }, true);
    }
    cart.body.wakeUp();
  }

  function updateCartMaterialsFromSlots(slots) {
    const carts = getAllCartsRef() || allCarts;
    if (!carts || !Array.isArray(slots)) return;

    const youConnId = Netcode.getYouConnId();

    for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
      const slot = slots[slotIndex];
      const cart = carts[slotIndex];
      if (!slot || !cart?.mesh) continue;

      if (slot.kind === "empty") {
        cart.mesh.visible = false;
        if (cart.body) cart.body.setEnabled(false);
        continue;
      }

      if (slot.kind === "human" || slot.kind === "npc") {
        cart.mesh.visible = true;
        if (cart.body) cart.body.setEnabled(true);
      }

      const finalHex = slot.cupPaint ?? displayColorHexForSlot(slot);
      const themeId = cart.cartThemeId
        ?? resolveCartThemeForSlot(slot, { youConnId });
      let cache = cart._materialCache || (cart._materialCache = buildCartMaterialCache(cart.mesh));
      const trimBefore = /** @type {any} */ (cache).emissiveTrimMul ?? 1;

      applyThemeColorToCache(cache, themeId, finalHex);

      const theme = getCartTheme(themeId);
      if (theme.patternPolicy !== "disable") {
        const patternId = resolveCartPatternForSlot(slot, { youConnId });
        const allowFoil = isFoilPattern(patternId);
        const prevFrameMat = cart.mesh.getObjectByName?.("CartFrame")?.material;
        applyCartPattern(cart.mesh, patternId, finalHex, { allowFoil, allowWebGpuTsl: true });
        if (cart.mesh.getObjectByName?.("CartFrame")?.material !== prevFrameMat) {
          cache = cart._materialCache = buildCartMaterialCache(cart.mesh);
        }
        cart.cartPatternId = patternId;
        cart.cartFoilAllowed = allowFoil;
        // * FIX-EMISSIVE — THE live match path. Carts are built by prepareRaveGltfCart with no
        // * patternId, so they are all born "classic"; this is where the real pattern is known.
        // * Without this line every match cart stays trimmed and patterned carts never return
        // * to 1 — the fix inverted, while the menu preview still looks correct.
        // * Re-applies the colour because the trim only takes effect on the next recolor.
        if (setEmissiveTrimMul(cache, patternId, cart.mesh) !== trimBefore) {
          applyThemeColorToCache(cache, themeId, finalHex);
        }
      }

      cart.cartColor = finalHex;
      // * NET-LOOK-ACC-1: cache only — style is baked into the cloned GLTF materials, so a
      // * live cart keeps its current glasses. This is what rebuildCartVisualsIntoRoot reads
      // * (entities.js), so a peer's new style lands on that cart's next KO respawn instead
      // * of never.
      cart.cartSunglassesStyle = resolveCartSunglassesStyleForSlot(slot, { youConnId });
      const basketId = resolveCartBasketForSlot(slot, { youConnId });
      if (cart.cartBasketId !== basketId) {
        cart.cartBasketId = basketId;
        const fillLevel = cargoFillLevelFor(cart.lifeCargoPoints);
        const basketVisible = !cart.hasSpilled && !cart.isShattering && cart.respawnAtMs == null && fillLevel > 0;
        syncThemedBasketOnCart(cart.mesh, basketId, { visible: basketVisible, fillLevel });
        if (cart.cargoBay) {
          cart.cargoBay.visible = !isGlbBasket(basketId) && basketVisible;
        }
      }
    }
    scheduleSlotsMaterialWarmup();
  }

  function updateHudColorsFromSlots(slots) {
    HUD.refreshScoreBoxGlows(slots, Netcode.getYouConnId());
  }

function triggerImpactPulse(strength) {
  const pass = getFxPass();
  if (!pass?.enabled || !pass.uniforms) return;
  const now = performance.now();
  if (now >= impactPulse.until) {
    impactPulse.baseVignette = pass.uniforms.uVignette.value;
    impactPulse.baseAberration = pass.uniforms.uAberration.value;
  }
  impactPulse.strength = Math.min(strength, 0.9);
  impactPulse.until = now + impactPulse.durationMs;
}
function armHitStop(durationMs, blendMs, nowMs = performance.now()) {
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  if (reducedMotion || !(durationMs > 0)) return;
  // * max-of so a 30ms heavy-ram micro-hitstop can never truncate an active 80ms KO freeze.
  const nextUntil = nowMs + durationMs;
  if (nextUntil > hitStop.until) {
    hitStop.until = nextUntil;
    hitStop.blendUntil = Math.max(hitStop.blendUntil, nextUntil + Math.max(0, blendMs));
  }
}
function triggerLocalRamShake(intensity, isBoosting = false) {
  const fx = /** @type {Record<string, any>} */ (CONFIG.ramming?.fx ?? {});
  const minI = isBoosting
    ? (fx.shakeBoostMinIntensity ?? 0.16)
    : (fx.shakeMinIntensity ?? 0.22);
  if (intensity < minI) return;
  const clampedI = Math.min(intensity, 1.2);
  // * Attacker-side pulse runs softer than victim-side — you need to keep aiming
  // * through your own hit feedback (playtest 07-17: "flash too disorienting").
  triggerImpactPulse(clampedI * 0.7);
  hapticPulse(clampedI * 0.7, clampedI * 0.4, 60 + clampedI * 60);
  if (isBoosting && clampedI >= (fx.heavyHitStopMinIntensity ?? 0.55)) {
    const now = performance.now();
    if (now >= nextRamFreeze && now >= hitStop.until) {
      armHitStop(fx.heavyHitStopMs ?? 30, fx.heavyHitStopBlendMs ?? 60, now);
      if (hitStop.until > now) nextRamFreeze = now + (fx.heavyHitStopCooldownMs ?? 600);
    }
  }
  if (isBoosting && clampedI >= 0.72) {
    getHud()?.triggerImpactFrame?.("ram", { intensity: clampedI });
  }
}
/** A counter, broken crate or promotion in Gary's fight. Presentation only. */
function onBossImpact({ ms, strength }) {
  triggerImpactPulse(strength * 0.7);
  hapticPulse(strength * 0.8, strength * 0.5, 80 + strength * 60);
  armHitStop(ms, 70);
}
// * Victim-side ram feedback — haptics/post-FX from shakeMinIntensity; directional DOM
// * vignette from hitDirMinIntensity (HIT-FEEL-1: Round 1 quiet incoming, Round 2 wake normals).
/**
 * @param {number} intensity
 * @param {boolean} [isBoosting]
 * @param {number} [hitFromX] World-XZ direction the blow came from (attacker relative to you)
 * @param {number} [hitFromZ]
 * @param {number} [rammerSlot]
 */
function triggerLocalHitTaken(intensity, isBoosting = false, hitFromX = 0, hitFromZ = 0, rammerSlot = -1) {
  const fx = /** @type {Record<string, any>} */ (CONFIG.ramming?.fx ?? {});
  const clampedI = Math.min(Math.max(Number(intensity) || 0, 0), 1.35);

  // * Directional hit cue first — lower floor than rumble so everyday rams still read.
  // * fxIntensity is impulse/maxImpulse; typical non-boost rams often land ~0.1–0.35.
  const vignetteMin = fx.hitDirMinIntensity ?? 0.14;
  if (clampedI >= vignetteMin) {
    pulseLocalHitDirectionVignette(clampedI, hitFromX, hitFromZ, rammerSlot, isBoosting);
  }

  const minI = isBoosting
    ? (fx.shakeBoostMinIntensity ?? 0.16)
    : (fx.shakeMinIntensity ?? 0.22);
  if (clampedI < minI) return;
  triggerImpactPulse(Math.min(clampedI * 1.15, 1.2));
  hapticPulse(clampedI * 0.85, clampedI * 0.5, 70 + clampedI * 70);
  if (clampedI >= (fx.hitLowPassMinIntensity ?? 0.45)) {
    AudioManager.pulseMusicLowPass(fx.hitLowPassMs ?? 180);
  }
}

/**
 * @param {number} clampedI Raw collision intensity (often << 1 for normal rams).
 * @param {number} hitFromX
 * @param {number} hitFromZ
 * @param {number} [rammerSlot]
 * @param {boolean} [isBoosting]
 */
function pulseLocalHitDirectionVignette(clampedI, hitFromX, hitFromZ, rammerSlot = -1, isBoosting = false) {
  const cart = localCartForConnId();
  if (!cart?.body || typeof HUD.pulseHitDirection !== "function") return;

  // * Remap low impulse intensities into a readable display range (HIT-FEEL-1 Round 1:
  // * quieter love-taps; hard/nitro still near full via sqrt). Knobs on CONFIG.ramming.fx.
  const fx = /** @type {Record<string, any>} */ (CONFIG.ramming?.fx ?? {});
  const bias = fx.hitDirDisplayBias ?? 0.3;
  const scale = fx.hitDirDisplayScale ?? 0.62;
  const displayI = Math.min(1, bias + Math.sqrt(Math.min(clampedI, 1.2)) * scale);

  const len = Math.hypot(hitFromX, hitFromZ);
  let top = 0;
  let right = 0;
  let bottom = 0;
  let left = 0;
  if (len > 1e-4) {
    const nx = hitFromX / len;
    const nz = hitFromZ / len;
    const rot = cart.body.rotation();
    _hitDirQuat.set(rot.x, rot.y, rot.z, rot.w);
    _hitDirFwd.set(0, 0, -1).applyQuaternion(_hitDirQuat);
    _hitDirFwd.y = 0;
    if (_hitDirFwd.lengthSq() > 1e-6) _hitDirFwd.normalize();
    else _hitDirFwd.set(0, 0, -1);
    _hitDirRight.crossVectors(_hitDirFwd, _hitDirUp).normalize();
    const sides = sideWeightsFromCartBasis(
      displayI,
      nx,
      nz,
      _hitDirFwd.x,
      _hitDirFwd.z,
      _hitDirRight.x,
      _hitDirRight.z,
    );
    top = sides.top;
    right = sides.right;
    bottom = sides.bottom;
    left = sides.left;
  } else {
    const u = displayI * 0.45;
    top = right = bottom = left = u;
  }

  const localSlot = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
  const slots = Netcode.getNetSlots();
  const attacker = rammerSlot !== localSlot ? slots?.[rammerSlot] : null;
  const colorCss = (attacker && displayCssColorForSlot(attacker))
    || getHud()?.colorHexToCss?.(displayColorHexForSlot(slots?.[localSlot]))
    || _playerAccentFromHud()
    || "#22e6ff";

  if (attacker && !cart.isShattering && cart.respawnAtMs == null && !cart.isSuddenDeathSpectator) {
    const strongest = Math.max(top, right, bottom, left);
    const side = len <= 1e-4 ? "" : strongest === top ? "FRONT" : strongest === right ? "RIGHT"
      : strongest === bottom ? "REAR" : "LEFT";
    HUD.showIncomingRam({
      name: attacker.name || `P${rammerSlot + 1}`, colorCss, side, isBoosting, intensity: clampedI,
    });
  }

  HUD.pulseHitDirection({
    intensity: displayI,
    top,
    right,
    bottom,
    left,
    colorCss,
    durationMs: 420 + displayI * 220,
  });
}

/** @returns {string | null} */
function _playerAccentFromHud() {
  try {
    return getComputedStyle(document.getElementById("hud") || document.documentElement)
      .getPropertyValue("--hud-player-accent")
      .trim() || null;
  } catch {
    return null;
  }
}
// Each cart sees the same contact in its own local frame.
const hitLocal = new THREE.Vector3();
const inversePose = new THREE.Quaternion();
function flexCart(mesh, intensity, x, z) {
  if (!mesh) return;
  if (!mesh.quaternion || !(x * x + z * z > 1e-8)) {
    animateCartImpactSquash(mesh, intensity);
    return;
  }
  hitLocal.set(x, 0, z).applyQuaternion(inversePose.copy(mesh.quaternion).invert());
  animateCartImpactSquash(mesh, intensity, {
    axis: Math.abs(hitLocal.x) > Math.abs(hitLocal.z) ? "x" : "z",
  });
}
function squashCartsOnImpact(rammerCart, victimCart, intensity, fromX = 0, fromZ = 0, type = "") {
  if (rammerCart && victimCart && Netcode.getIsHost()) {
    replayRecorder.contact(rammerCart.slotIndex, victimCart.slotIndex, intensity, performance.now());
  }
  // Guest snapshots can omit the normal. Resolve it before any local camera checks.
  if (rammerCart && victimCart && !fromX && !fromZ) {
    const r = rammerCart.body?.translation?.() ?? rammerCart.mesh?.position;
    const v = victimCart.body?.translation?.() ?? victimCart.mesh?.position;
    if (r && v) {
      fromX = r.x - v.x;
      fromZ = r.z - v.z;
    }
  }
  flexCart(victimCart?.mesh, Math.min(intensity * 1.1, 1.2), fromX, fromZ);
  flexCart(rammerCart?.mesh, intensity * 0.6, fromX, fromZ);
  const local = localCartForConnId();
  if (!local?.body || (local !== rammerCart && local !== victimCart)) return;
  if (rammerCart && victimCart) {
    const sign = local === victimCart ? 1 : -1;
    kickCamera(camera, sign * fromX, 0, sign * fromZ, Math.min(1, intensity));
  } else {
    // The environment event has no normal. Estimate it from the velocity
    // lost at contact, with vertical recoil on landings.
    const before = local._preStepLinvel;
    const after = local.body.linvel?.();
    const dx = before && after ? before.x - after.x : 0;
    const dz = before && after ? before.z - after.z : 0;
    if (type === "floor" || (!type && Math.hypot(dx, dz) < 0.5)) {
      kickCamera(camera, 0, -1, 0, intensity * 0.5);
    } else {
      kickCamera(camera, dx, 0, dz, intensity);
    }
  }
}
// * Attacker-side KO payoff — confirm sting + hitmarker + harder FOV punch + white
// * flash + aberration kick. Purely presentational — never touches physics dt.
function playLocalKoConfirmFeedback(victimSlot, comboTier = 1, opts = {}) {
  armHitStop(80, 120);
  const local = localCartForConnId()?.body?.translation?.();
  const target = getAllCartsRef()?.[victimSlot]?.body?.translation?.();
  if (local) kickCamera(camera, target ? target.x - local.x : 0, 0, target ? target.z - local.z : 0, 1.4);
  killFlash.strength = 0.45;
  killFlash.until = performance.now() + killFlash.durationMs;
  triggerImpactPulse(0.4);
  hapticPulse(0.9, 0.6, 120);
  AudioManager.duckMusic(0.45, 600);
  AudioManager.playSfx("killConfirm", undefined, {
    rate: killConfirmRateForComboTier(comboTier),
  });
  getHud()?.showKillConfirm?.();
  getHud()?.triggerImpactFrame?.("ko", {
    comboTier,
    isLeaderDown: Boolean(opts.isLeaderDown),
    isSuddenDeath: Boolean(opts.isSuddenDeath ?? GameState.getRoundState()?.isSuddenDeath),
  });
}

// * PACE-KO-1: host-confirmed at the shared rim crossing; the tuned fall and explosion
// * continue untouched. Remember the victim so its later authoritative fall only adds score.
function onLocalKoConfirm(victimSlotIndex) {
  if (!Number.isInteger(victimSlotIndex)) return;
  const nowMs = performance.now();
  const localSlot = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
  showKoImpact(camera, getAllCartsRef(), localSlot, victimSlotIndex, {
    early: true, sudden: GameState.getRoundState()?.isSuddenDeath,
  }, nowMs);
  earlyKoConfirmByVictim.set(victimSlotIndex, nowMs);
  for (const [slot, atMs] of earlyKoConfirmByVictim) {
    if (nowMs - atMs > 5000) earlyKoConfirmByVictim.delete(slot);
  }
  const localCart = localCartForConnId();
  const activeTier = localCart && localCart.comboTier > 0 && nowMs < (localCart.comboExpiryMs ?? 0)
    ? localCart.comboTier + 1
    : 1;
  playLocalKoConfirmFeedback(victimSlotIndex, activeTier);
}

// * Full death still owns scoring, announcer, shatter, and respawn timing. If an early
// * P2P confirm was dropped, replay the full attacker feedback here as a loss-safe fallback.
function onLocalKillConfirm(victimSlotIndex, comboTier, koEvent) {
  const earlyAtMs = earlyKoConfirmByVictim.get(victimSlotIndex);
  const resolvedTier = comboTier ?? koEvent?.comboTier ?? 1;
  const isLeaderDown = Boolean(koEvent?.reward?.leader > 0);
  const isSuddenDeath = Boolean(GameState.getRoundState()?.isSuddenDeath);
  if (earlyAtMs != null && performance.now() - earlyAtMs <= 5000) {
    earlyKoConfirmByVictim.delete(victimSlotIndex);
    // * Early confirm didn't know leader-down bonus yet; fire marquee impact frame if owed.
    if (isLeaderDown && resolvedTier < 2 && !isSuddenDeath) {
      getHud()?.triggerImpactFrame?.("ko", { comboTier: resolvedTier, isLeaderDown, isSuddenDeath });
    }
  } else {
    playLocalKoConfirmFeedback(victimSlotIndex, resolvedTier, { isLeaderDown, isSuddenDeath });
  }
  if (koEvent?.reward) getHud()?.showScoreFloat?.(koEvent.reward, koEvent.cause);
}

/**
 * Local-victim KO feedback — a HUD-only red edge pulse and center shockwave. It runs from the
 * finalized KO Event, so rams, self-falls, and environmental falls follow the same path.
 * @param {import("../scoring/koEvent.js").KOEvent} _koEvent
 */
function onLocalDoomed(_koEvent) {
  resetLocalHopForgiveness();
  triggerImpactPulse(0.65);
  getHud()?.showDoomedFeedback?.();
}

/**
 * Arena-wide KO light flash — every peer sees the club react (not just the scorer).
   * @param {import("../scoring/koEvent.js").KOEvent} koEvent
   */
function onArenaKoFlash(koEvent) {
  if (Netcode.getIsHost()) replayRecorder.knockout(koEvent);
  if (koEvent.isKill) {
    showKoImpact(camera, getAllCartsRef(), koEvent.attackerSlotIndex, koEvent.victimSlotIndex, {
      final: koEvent.isFinalBlow,
    });
  }
  const slots = Netcode.getNetSlots();
  const colorSlotIndex = koEvent.attackerSlotIndex != null
    ? koEvent.attackerSlotIndex
    : koEvent.victimSlotIndex;
  const slot = slots?.[colorSlotIndex];
  const hex = displayColorHexForSlot(slot);
  // * First blood: the match's first KO gets a bigger flash + hitmarker so the opening
  // * elimination reads as an event, not just another KO. Keyed by round so it re-arms
  // * each round; fires for every peer (this reactor runs on all clients).
  const roundKey = GameState.getRoundState()?.startedAtMs ?? 0;
  const isFirstBlood = koEvent.isKill && firstBloodRoundKey !== roundKey;
  if (isFirstBlood) firstBloodRoundKey = roundKey;
  if (koEvent.isKill) announceBillboardKo(isFirstBlood, koEvent.wasCritical);
  if (koEvent.isKill && koEvent.attackerSlotIndex != null && getCurrentLevelId() === "testArena") {
    scene?.dispatchEvent({ type: "checkout-ko", attackerSlotIndex: koEvent.attackerSlotIndex,
      victimSlotIndex: koEvent.victimSlotIndex, wasCritical: koEvent.wasCritical });
  }
  // The victim may already be below the deck. Mark the credited cart instead.
  if (koEvent.isKill && koEvent.wasCritical && koEvent.attackerSlotIndex != null) {
    const attacker = allCarts?.[koEvent.attackerSlotIndex];
    const p = attacker?.mesh?.position;
    if (p && attacker.respawnAtMs == null) {
      showArenaPulse(scene, p.x, p.z, Simulation.sampleZoneFloorY(p.x, p.z) ?? 0, hex, true);
    }
  }
  const presentation = getArenaKoPresentationProfile(koEvent, isFirstBlood);
  // * Reduced strengths vs the original reactive mode — a punch accent, not a recolor.
  triggerArenaKoFlash(hex, {
    strength: presentation.strength,
    durationMs: presentation.durationMs,
  });
  // * World hitmarker at the victim — every peer sees where the KO landed.
  const victim = allCarts?.[koEvent.victimSlotIndex];
  if (scene && victim) {
    let px = 0;
    let py = 1;
    let pz = 0;
    if (victim.body) {
      const t = victim.body.translation();
      px = t.x;
      py = t.y + 0.55;
      pz = t.z;
    } else if (victim.mesh) {
      px = victim.mesh.position.x;
      py = victim.mesh.position.y + 0.35;
      pz = victim.mesh.position.z;
    }
    spawnKoWorldHitmarker(
      scene,
      px,
      py,
      pz,
      hex,
      presentation.hitmarkerIntensity,
      import.meta.env?.DEV && koEvent.isKill && victim.koContact?.attackerSlotIndex === koEvent.attackerSlotIndex
        ? { ...victim.koContact, color: displayColorHexForSlot(slots?.[koEvent.victimSlotIndex]) }
        : null,
    );
  }
  // * Scoreboard rampage pips ride this reactor because it fires for every fall on
  // * every client: refresh the attacker's streak, clear the fallen victim's.
  if (koEvent.attackerSlotIndex != null && (koEvent.comboTier ?? 0) > 0) {
    getHud()?.noteComboPip?.(koEvent.attackerSlotIndex, koEvent.comboTier, koEvent.comboMultiplier ?? 1);
  }
  getHud()?.noteComboPip?.(koEvent.victimSlotIndex, 0);
  // * Crowd cheer on kills — Classic Record only (the one arena with a visible crowd;
  // * a cheering audience in the Storerooms would break the liminal theme).
  if (koEvent.isKill && getCurrentLevelId() === "classicRecord") {
    SfxSynth.playCrowdCheer(0.55 + Math.min(koEvent.comboTier ?? 0, 3) * 0.12);
  }
  // * The crowd bed reacts too (Classic hype layer; no-op elsewhere): kills swell it,
  // * combos and first blood push it toward a roar, plain falls nudge it.
  ArenaAmbience.bumpCrowdExcitement(
    (koEvent.isKill ? 0.4 + Math.min(koEvent.comboTier ?? 0, 3) * 0.12 : 0.16)
      * (isFirstBlood ? 1.35 : 1),
  );
}

function triggerSpillNetcode(slotIndex, pos, quat, vel, cargoBay, count, eventId = null, fillLevel = null) {
  if (!Netcode.getIsHost()) return;
  // * Host-computed rammer for progression. Clients never derive lastHitBy. Host does
  // * not receive its own sendToAll, so local credit runs here when the attacker is us.
  const attackerSlotIndex = resolveRecentRammer(
    GameState.getLastHitBy(),
    slotIndex,
    getRoundClockNowMs(),
    CONFIG.scoring?.hitWindowMs ?? 3000,
  );
  const hostSeq = typeof Netcode.getHostSeq === "function" ? Netcode.getHostSeq() : 0;
  const eid = typeof eventId === "string" && eventId.length > 0 ? eventId : `s${hostSeq}.${slotIndex}`;
  /** @type {Record<string, unknown>} */
  const spillPayload = {
    type: MSG.spill,
    eid,
    slotId: slotIndex,
    pos,
    quat,
    vel,
    cargoBay: !!cargoBay,
    count,
    attackerSlotIndex,
  };
  if (typeof fillLevel === "number" && Number.isFinite(fillLevel)) {
    spillPayload.fillLevel = Math.max(0, Math.min(3, Math.floor(fillLevel)));
  }
  Netcode.sendP2PEvent(spillPayload);
  const localSlot = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
  if (shouldCreditLocalSpill(attackerSlotIndex, localSlot)) {
    noteSpill(slotIndex);
    creditLocalSpillCause();
  }
}

/**
 * Spill Bonus feed + (local attacker only) score float / light confirm.
 * Host: onSpillBonusAward. Clients: netcode MSG.spillBonus (scores still via round).
 * @param {{ attackerSlotIndex?: number, victimSlotIndex?: number, points?: number }} award
 */
function presentSpillBonusAward(award) {
  if (!award) return;
  const attackerSlotIndex = Number(award.attackerSlotIndex);
  const victimSlotIndex = Number(award.victimSlotIndex);
  const points = Math.max(0, Number(award.points) || 0);
  if (!Number.isFinite(attackerSlotIndex) || !Number.isFinite(victimSlotIndex) || points <= 0) {
    return;
  }
  const slots = Netcode.getNetSlots();
  const attacker = slots?.[attackerSlotIndex];
  const victim = slots?.[victimSlotIndex];
  const actorName = attacker?.name || `P${attackerSlotIndex + 1}`;
  const targetName = victim?.name || `P${victimSlotIndex + 1}`;
  const actorColor = getHud()?.colorHexToCss?.(displayColorHexForSlot(attacker)) ?? null;
  const targetColor = getHud()?.colorHexToCss?.(displayColorHexForSlot(victim)) ?? null;
  getHud()?.addKillFeedEntry?.(actorName, actorColor, "SPILLED", targetName, targetColor, 0, 1);

  const localSlot = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
  if (attackerSlotIndex !== localSlot) return;

  getHud()?.showScoreFloat?.(
    {
      base: points,
      critical: 0,
      leader: 0,
      highGround: 0,
      multiplier: 1,
      total: points,
    },
    "spill_bonus",
  );
  // * Lighter than a full KO confirm — just enough for the +1 to land.
  hapticPulse(0.35, 0.25, 45);
  SfxSynth.playKillConfirm();
}

function stopChargeSfxForCart(cart) {
  if (!cart) return;
  if (cart.chargeUpSfxId != null) {
    AudioManager.stopSfx("chargeUp", cart.chargeUpSfxId);
    cart.chargeUpSfxId = null;
  }
  cart.isChargingBoost = false;
  cart.boostChargeStartedAtMs = 0;
}

/**
 * Starts the local presentation loop for an NPC charge.
 * Remote humans never use this path: their own client already owns its charge SFX.
 */
function startNpcChargeSfx(cart) {
  if (!cart || cart.chargeUpSfxId != null) return;
  cart.chargeUpSfxId = AudioManager.playSfx("chargeUp", undefined, { volume: 0.45 });
}

/**
 * Frozen-world / round-boundary sweep: stops any looping charge-up SFX on every cart.
 * Charging through a solo pause or running→podium transition otherwise leaks the loop —
 * run BEFORE any transient reset (resetCartTransientState already stops by id, but
 * the sweep is what catches no-handle orphans).
 */
function stopAllChargeSfx() {
  for (const cart of getAllCartsRef() || []) stopChargeSfxForCart(cart);
  // * No-handle orphan killer: any missed stop path leaves chargeUp looping forever
  // * (NET-1 rematch + mid-round cancel when localCart identity is briefly wrong).
  // * Frozen-world / round-boundary ONLY — do not call this during an online mid-round
  // * pause; a global sweep would cut other carts' live charge loops.
  AudioManager.stopAllSfx?.("chargeUp");
}

function scheduleRespawn(cart, now) {
  if (!cart || cart.respawnAtMs !== null) return;
  cart.respawnAtMs = now + (CONFIG.fall?.respawnDelayMs ?? 1000); // * respawn after shatter VFX plays out
  // * Charge SFX already stopped via gameFlow onCartOutOfPlay at fall start.
  if (cart === localCartForConnId()) {
    stopChargeSfxForCart(cart);
    AudioManager.playCartDeath();
  }
}

function scheduleStuckRespawn(cart) {
  if (!cart?.body || cart.respawnAtMs !== null) return;
  stopChargeSfxForCart(cart);
  Entities.doRespawn(cart);
  Entities.resetCartIdleWatch(cart);
}

function makeNameLabel(contentHtml, color) {
  const el = document.createElement("div");
  el.className = "cart-nametag";
  el.innerHTML = contentHtml;
  // * Layout/size live in hud.css (fluid + mobile/coarse). Only the cart color
  // * is dynamic — do not set padding/fontSize here or media queries lose.
  // * 6a demotes it from a 2.5px neon edge to the punched hole's ring: the
  // * plate is a hairline price tag, identity rides the tag's own hardware.
  el.style.setProperty("--nt", color);

  const label = new CSS2DObject(el);
  label.center.set(0.5, 0);
  return label;
}

function updateNameLabels() {
  const leaderSlot = HUD.getLeaderSlotIndex();
  // In a two-cart duel the player's tag hides Gary's launchers. The
  // phase strip identifies Gary and already points toward him.
  const duel = getCupMatch()?.boss === "gary";
  for (let i = 0; i < allCarts.length; i++) {
    const slot = Netcode.getNetSlots()[i];
    const cart = allCarts[i];
    if (!slot || !cart || !cart.mesh) continue;
    const isHiddenCart =
      duel ||
      slot.kind === "empty" ||
      cart.mesh.visible === false ||
      cart.isSuddenDeathSpectator === true;
    if (isHiddenCart) {
      if (nameLabels[i]) nameLabels[i].visible = false;
      continue;
    }

    const name = slot.name || `P${i + 1}`;
    const colorCSS = displayCssColorForSlot(slot);

    const personality = cart.aiPersonality || (slot.kind === "npc" ? getNpcPersonality(name) : null);
    const meta = personality ? (PERSONALITY_META[personality.name] || null) : null;
    const introMode = meta && GameState.getRoundState().phase === "countdown" ? "intro" : "normal";
    // * Host glyph only means something online — solo/testdrive is always "host".
    const mode = Netcode.detectGameMode();
    const hostGlyphEligible = mode !== "solo" && mode !== "testdrive";
    const isHostSlot = hostGlyphEligible && Boolean(slot.connId && slot.connId === Netcode.getHostId());
    // * CARGO-HUD-1: lifeCargoPoints is already client-side for every cart (host sim
    // * locally, `lc` off the snapshot for remotes) — this is a read, never a sync.
    const cargo = {
      tier: cargoTierFor(cart.lifeCargoPoints),
      fill: cargoFillLevelFor(cart.lifeCargoPoints),
    };
    const contentHtml = nametagHtml(name, meta, introMode, isHostSlot, i === leaderSlot, cargo);

    if (nameLabels[i]) {
      nameLabels[i].visible = true;
      if (
        nameLabels[i]._labelHtml !== contentHtml ||
        nameLabels[i]._labelColor !== colorCSS
      ) {
        nameLabels[i].element.innerHTML = contentHtml;
        nameLabels[i].element.style.setProperty("--nt", colorCSS);
        nameLabels[i]._labelHtml = contentHtml;
        nameLabels[i]._labelColor = colorCSS;
      }
    } else {
      const label = makeNameLabel(contentHtml, colorCSS);
      label._labelHtml = contentHtml;
      label._labelColor = colorCSS;
      scene.add(label);
      nameLabels[i] = label;
    }
  }
  while (nameLabels.length > allCarts.length) {
    const removedLabel = nameLabels.pop();
    if (!removedLabel) continue;
    scene.remove(removedLabel);
    if (removedLabel.element?.parentNode) {
      removedLabel.element.parentNode.removeChild(removedLabel.element);
    }
  }
}

// Position name labels each frame (called in game loop)
function positionNameLabels() {
  // * Content refresh is diff-gated (innerHTML only on change), so running it per
  // * frame is cheap and keeps phase-driven states live (countdown personality
  // * intro collapsing at GO, host glyph moving on migration).
  updateNameLabels();
  HUD.updateLeaderDirection(camera, localCartForConnId(), allCarts[HUD.getLeaderSlotIndex()]);
  for (let i = 0; i < nameLabels.length; i++) {
    const label = nameLabels[i];
    const cart = allCarts[i];
    if (!label || !label.visible || !cart || !cart.body || !cart.mesh) continue;
    const pos = cart.mesh.position;
    label.position.set(pos.x, pos.y + 3.0, pos.z);
    const distance = Math.max(0.001, camera.position.distanceTo(label.position));
    const scale = clamp(18 / distance, 0.65, 1.2);
    label.element.style.transform = `translate(-50%, 0) scale(${scale})`;
  }
}

function bootstrapSessionCarts(expectedGen) {
  if (getAllCartsRef()?.length && getLastSuccessfulHelloGen() === expectedGen) {
    return getAllCartsRef();
  }

  if (expectedGen != null && expectedGen !== helloGate.getGeneration()) {
    return null;
  }
  // * Cap-63: do not call destroySessionCarts() here — that resetSessionCartBootstrap()
  // * nulls the in-flight ensureSessionCartsReady promise mid-warm so isSessionCartsReady
  // * flipped true as soon as carts existed (before play-shader / carts-ready). Tear down
  // * cart bodies only; leave the bootstrap promise latch intact.
  cancelSlotsMaterialWarmup();
  stopAllChargeSfx();
  clearGaryFight();
  Entities.destroyCarts({ scene, nameLabels });
  clearNpcCartCache();
  allCarts = [];
  setAllCartsRef(null);
  sessionRefs.clearSessionCallbackRefs();

  const boss = Netcode.detectGameMode() === "solo" && getCupMatch()?.boss === "gary";
  const { allCarts: carts, nextPendingMidRoundJoinRespawnConnId } = Entities.initCarts({
    scene,
    world: getWorld(),
    ramBoostStreaks,
    netSlots: Netcode.getNetSlots(),
    youConnId: Netcode.getYouConnId(),
    CART_COLORS,
    colorHexForSlot: displayColorHexForSlot,
    themeForSlot: (slot) => resolveCartThemeForSlot(slot, { youConnId: Netcode.getYouConnId() }),
    pendingMidRoundJoinRespawnConnId: getPendingMidRoundJoinRespawnConnId(),
    ...(boss
      ? {
        // The eastern aisle clears the center furniture and all four shafts.
        spawnForSlot: i => ({ x:10, y:.72, z:i === 0 ? 12 : -9 }),
        spawnYawForSlot: i => i === 0 ? 0 : Math.PI,
      }
      : Netcode.detectGameMode() === "testdrive"
      ? {
        spawnForSlot: () => testDriveSpawnForSlot(0, CONFIG),
        spawnYawForSlot: () => 0,
      }
      : {}),
  });
  if (expectedGen != null && expectedGen !== helloGate.getGeneration()) {
    stopAllChargeSfx();
  Entities.destroyCarts({ scene, nameLabels });
    return null;
  }
  setPendingMidRoundJoinRespawnConnId(nextPendingMidRoundJoinRespawnConnId);
  allCarts = carts;
  setAllCartsRef(carts);
  // * Full ref re-wire (not just getAllCartsRef): a prior returnToMenu cleared the
  // * input-axis/trigger refs, and re-entering a session must restore them or the
  // * non-host predicts with null input forever (07-17 spawn-platform freeze).
  rewireSessionNetcodeRefs();
  Netcode.setRefs({ getAllCartsRef: () => getAllCartsRef() });
  // * Slot colors are authoritative: server-provided in multiplayer (accepted verbatim),
  // * and declashed once at init for solo/testdrive. No re-derivation here.
  updateCartMaterialsFromSlots(Netcode.getNetSlots());
  if (boss) prepareGary(carts[1]);
  sessionRefs.updateNameLabelsRef.current = updateNameLabels;
  updateNameLabels();
  if (Netcode.getIsHost() && !Netcode.getHostSendTimer()) Netcode.startHostSendLoop();
  Netcode.setAuthorityMode(Netcode.getIsHost());
  gameCtx.registerRuntime({
    getAllCarts: () => allCarts,
    getAllCartsRef: () => getAllCartsRef(),
  });
  // * Joiner-desync drain: a room-authoritative levelId that arrived on hello (or
  // * an early MSG.round) while the play-entry was still tearing down the menu is
  // * latched in pendingArenaRotationLevelId. Now that carts exist and the world is
  // * live, retry the swap so the joiner ends up on the room's arena, not their
  // * own menu pick.
  void drainPendingArenaRotation();
  // * NET-2: hello may have cached a spawn snapshot before bodies existed.
  Netcode.reapplyCachedCartsSnapshot?.();
  return carts;
}

function destroySessionCarts() {
  cancelSlotsMaterialWarmup();
  stopAllChargeSfx();
  clearGaryFight();
  Entities.destroyCarts({ scene, nameLabels });
  clearNpcCartCache();
  allCarts = [];
  setAllCartsRef(null);
  resetSessionCartBootstrap();
  sessionRefs.clearSessionCallbackRefs();
}

function getAiAxis(now, cart) {
  const gary = getGaryFight();
  if (gary && cart?.slotIndex === 1) return gary.axis;
  // * Solo rubberband is host-local AI only — never arm it for multiplayer rooms.
  Simulation.setSoloRubberbandActive(Netcode.detectGameMode() === "solo");
  // * Latch room difficulty once for the host brain (Quickplay → medium; Solo/Friends → store).
  Netcode.ensureHostAiDifficultyLatched(Netcode.detectGameMode());
  const axis = Simulation.getAiAxis(now, cart, allCarts, Netcode.getNetSlots());
  // * NPC-ABORT-BURST-1: unsafe abort must set boostCancel (producer for
  // * cancelNpcBoostCharge). Close-range abort on a live floor target still
  // * early-releases when the cart-yaw runway is clear.
  const hold = resolveNpcChargeHold(cart, allCarts);
  if (hold) Object.assign(axis, hold);
  return axis;
}

/**
 * Starts an Auto-Charge Boost for a human cart, or the selected NPC boost mode.
 *
 * Human path (default): sets `isChargingBoost` + records the start time + plays the
 * looping charge-up SFX locally. On button release, `applyArcadeControls`
 * calls `onBoostRelease` for the burst sound and visual pulse.
 *
 * NPC charge state is held by the host AI fixed tick. Instant remains available for
 * chase, escape, and recovery intents.
 *
 * @param {ReturnType<typeof createCart>} cart
 * @param {number} nowMs
 * @param {{ instant?: boolean }} [opts]
 */
/**
 * @param {ReturnType<typeof createCart>} cart
 * @param {number} nowMs
 * @param {{ instant?: boolean, silent?: boolean }} [opts]
 *   silent — skip charge SFX (reconcile replay re-arms without stacking loops).
 */
function triggerRamBoost(cart, nowMs, opts = {}) {
  const mode = startRamBoost(cart, nowMs, opts);
  if (!mode) return;
  if (mode === "charge") {
    const isLocal = cart === localCartForConnId();
    if (isLocal && !opts.silent) {
      // * Stop any orphaned charge loop before starting a new one (reconcile used to
      // * clear isChargingBoost without stopping SFX — re-press stacked loops).
      if (cart.chargeUpSfxId != null) {
        AudioManager.stopSfx("chargeUp", cart.chargeUpSfxId);
        cart.chargeUpSfxId = null;
      }
      // * Looping charge-up SFX; stopped on release / interrupt via onBoostRelease or respawn.
      cart.chargeUpSfxId = AudioManager.playSfx("chargeUp");
    } else if (Netcode.getNetSlots()?.[cart.slotIndex]?.kind === "npc") {
      // * Solo host has no incoming snapshot for its NPCs. Play the same local
      // * presentation loop that non-host clients start from the `ch` wire edge.
      startNpcChargeSfx(cart);
    }
    return;
  }

  const isLocal = cart === localCartForConnId();
  if (isLocal) {
    AudioManager.playSfx("boost");
    if (cart.mesh) animateCartBoostPulse(cart.mesh);
    flashBoostActivate();
  } else {
    // * NPC / remote-human boosts are audible + pulsed for everyone (attenuated;
    // * the screen flash stays owner-only).
    AudioManager.playSfx("boost", undefined, { volume: 0.45 });
    if (cart.mesh) animateCartBoostPulse(cart.mesh);
  }
}

/**
 * Auto-Charge Boost release callback — invoked by `applyArcadeControls` (via the sim
 * callbacks) when a charging cart hits `boostChargeTimeMs` or early-releases after 100ms.
 * Stops the looping charge SFX and fires the boost/nitro SFX + visual pulse for the
 * local cart. Remote-cart releases on the host are silent here (the owning client plays
 * its own SFX locally).
 *
 * @param {ReturnType<typeof createCart>} cart
 */
function onBoostRelease(cart) {
  if (!cart) return;
  const isLocal = cart === localCartForConnId();
  if (cart.chargeUpSfxId != null) {
    AudioManager.stopSfx("chargeUp", cart.chargeUpSfxId);
    cart.chargeUpSfxId = null;
  }
  const mul = cart.boostChargeMultiplier || 1;
  const powered = Boolean(cart.boostPoweredExit);
  const cfg = CONFIG.cart.ramBoost.boostCharge;
  const t = clamp((mul - cfg.boostMinMultiplier) / (cfg.boostMaxMultiplier - cfg.boostMinMultiplier), 0, 1);
  AudioManager.playSfx("boost", undefined, {
    rate: 0.88 + 0.24 * t, volume: (isLocal ? 1 : 0.45) * (0.72 + 0.28 * t),
  });
  if (cart.mesh) {
    animateCartBoostPulse(cart.mesh, { chargeMul: mul, powered });
    spawnRamBoostIgnitionBurst(cart, performance.now(), mul, powered);
  }
  if (isLocal) {
    if (powered) AudioManager.playSfx("hop", undefined, { rate: 1.65, volume: 0.5 });
    punchBoostCamera(camera, powered ? 1.2 : t);
    flashBoostActivate();
    hapticPulse(powered ? 0.8 : 0.2 + 0.4 * t, powered ? 1 : 0.4 + 0.45 * t,
      powered ? 110 : Math.round(40 + 45 * t));
  }
}

/**
 * Auto-Charge Boost cancel callback — invoked by `applyArcadeControls` when the
 * player releases the boost button before 100ms of charging. Stops the looping
 * charge-up SFX. The local driver gets a light cue that the press was too short.
 *
 * @param {ReturnType<typeof createCart>} cart
 */
function onBoostCancel(cart) {
  if (!cart) return;
  // * Always stop by id when present — only the local cart ever sets chargeUpSfxId.
  // * Gating on localCartForConnId() first left orphan loops when identity briefly
  // * mismatched after respawn/rebuild (charge cancelled, SFX kept looping).
  if (cart?.chargeUpSfxId != null) {
    AudioManager.stopSfx("chargeUp", cart.chargeUpSfxId);
    cart.chargeUpSfxId = null;
  }
  // * The countdown and podium input lock also cancels, but clears the start time first.
  if (!cart.boostChargeStartedAtMs || cart !== localCartForConnId()) return;
  AudioManager.playSfx("hop", undefined, { rate: 1.9, volume: 0.3 });
  HUD.noteBoostCancel();
  hapticPulse(0, 0.2, 25);
}

// * Local-input hop with a grounded gate: blocks air-hops / chain-hops (the human path
// * previously gated on cooldown only — 2 hops/s each +25 N·s up). NPC and remote-replay
// * hops keep going through triggerHop directly and are unaffected.

// * Grounded = static/kinematic-or-any surface within reach straight below the cart
// * center. Replaces the old `|lv.y| > 2.2` velocity gate, which ate legitimate hop
// * presses whenever vertical velocity spiked without leaving the ground — driving the
// * Sundial podium ramp at speed (~11° slope ⇒ lv.y ≈ 2.3+), trimesh seam micro-hops,
// * post-landing rebound. Do NOT exclude kinematic bodies: the Classic Record floor is
// * kinematicVelocityBased.
function isCartGrounded(cart) {
  if (isRapierExclusive()) return false;
  if (!getWorld() || !RAPIER || !cart?.body) return true; // no physics yet — don't eat input
  const p = cart.body.translation();
  if (!_hopGroundRay) _hopGroundRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  _hopGroundRay.origin.x = p.x;
  _hopGroundRay.origin.y = p.y;
  _hopGroundRay.origin.z = p.z;
  const maxToi = CONFIG.cart.size.y / 2 + 0.55; // resting clearance + slope/seam tolerance
  const hit = getWorld().castRay(
    _hopGroundRay,
    maxToi,
    true,
    undefined,
    undefined,
    // * Pass the Collider / RigidBody OBJECTS — Rapier's castRay reads `.handle` off
    // * them internally (`filterExcludeCollider ? filterExcludeCollider.handle : null`).
    // * Passing raw handle numbers makes the exclusion inert ((number).handle is
    // * undefined), so with solid=true the ray hits the cart's OWN collider at toi 0
    // * and this returns true unconditionally — defeating the anti-air-hop gate.
    cart.collider ?? undefined,
    cart.body ?? undefined,
  );
  return hit != null;
}

function tryExecuteLocalHop(cart, nowMs) {
  if (!cart?.body || cart._shatterState || cart.respawnAtMs != null) return false;
  const p = cart.body.translation();
  if (Simulation.isOnSpawnBooth(p)) return false; // still on the spawn booth
  if (nowMs - cart.lastHopAtMs < CONFIG.cart.hop.cooldownMs) return false;
  const grounded = isCartGrounded(cart);
  const vy = cart.body.linvel?.()?.y ?? 0;
  if (
    !canExecuteCoyoteHop({
      isGrounded: grounded,
      nowMs,
      lastGroundedAtMs,
      coyoteMs: CONFIG.cart.hop.coyoteMs ?? 100,
      vy,
      hoppedSinceGrounded,
    })
  ) {
    return false; // mid-air past coyote window — no air-hops / chain-hops
  }
  hopBufferUntilMs = 0;
  lastGroundedAtMs = 0;
  hoppedSinceGrounded = true;
  triggerHop(cart, nowMs);
  Input.requestHop();
  return true;
}

function attemptLocalHop(nowMs = performance.now()) {
  const cart = localCartForConnId();
  if (!cart?.body || cart._shatterState || cart.respawnAtMs != null) return false;
  const p = cart.body.translation();
  if (Simulation.isOnSpawnBooth(p)) return false; // still on the spawn booth
  if (tryExecuteLocalHop(cart, nowMs)) return true;
  const bufferMs = CONFIG.cart.hop.bufferMs ?? 110;
  if (bufferMs > 0) {
    hopBufferUntilMs = nowMs + bufferMs;
  }
  return false;
}

function drainBufferedLocalHop(nowMs = performance.now()) {
  if (GameState.getRoundState()?.phase !== "running") {
    resetLocalHopForgiveness();
    return false;
  }
  const cart = localCartForConnId();
  if (!cart?.body || cart._shatterState || cart.respawnAtMs != null) {
    resetLocalHopForgiveness();
    return false;
  }
  // * INPUT-COYOTE-1: track last grounded tick while on the play surface (below spawn booth).
  const p = cart.body.translation();
  if (!Simulation.isOnSpawnBooth(p)) {
    const grounded = isCartGrounded(cart);
    const vy = cart.body.linvel?.()?.y ?? 0;
    if (grounded && vy <= 0.5) {
      lastGroundedAtMs = nowMs;
      hoppedSinceGrounded = false;
    }
  } else {
    lastGroundedAtMs = 0;
    hoppedSinceGrounded = false;
  }
  if (hopBufferUntilMs <= 0) return false;
  if (nowMs > hopBufferUntilMs) {
    hopBufferUntilMs = 0;
    return false;
  }
  return tryExecuteLocalHop(cart, nowMs);
}

function triggerHop(cart, nowMs, { presentationOnly = false } = {}) {
  if (!cart?.body) return;
  if (nowMs - cart.lastHopAtMs < CONFIG.cart.hop.cooldownMs) return;
  cart.lastHopAtMs = nowMs;
  // * Arm one-shot landing feedback (rising-edge floor contact in simulation).
  cart.hopAwaitingLand = true;
  cart.hopAirborne = false;
  if (!presentationOnly) {
    cart.body.applyImpulse({ x: 0, y: CONFIG.cart.hop.impulse, z: 0 }, true);
  }
  if (cart === localCartForConnId()) {
    AudioManager.playSfx("hop");
  } else {
    // * Remote humans and NPCs hop audibly too (covers host-side sim hops AND the
    // * non-host snap.h presentation, which skips the physics impulse).
    AudioManager.playSfx("hop", undefined, { volume: 0.45 });
  }
}

/**
 * Hop landing thud + light dust. Fired once per hop on rising-edge floor contact
 * (simulation sets hopAwaitingLand / hopAirborne). Distinct from takeoff "hop" SFX.
 *
 * @param {ReturnType<typeof createCart>} cart
 * @param {number} intensity 0–1-ish from fall speed
 */
function onHopLand(cart, intensity) {
  if (!cart) return;
  const i = Math.max(0, Math.min(1, Number(intensity) || 0.3));
  const isLocal = cart === localCartForConnId();
  if (isLocal) {
    // * Floor sample as a softer/lower "thud" so it reads differently from takeoff hop.
    AudioManager.playSfx("floor", undefined, {
      volume: 0.5 + i * 0.4,
      rate: 0.78 + Math.random() * 0.08,
    });
    hapticPulse(0.18, 0.35, 28);
  } else {
    // * Remote / NPC: attenuated like boost so the field stays readable without spam.
    AudioManager.playSfx("floor", undefined, {
      volume: 0.22 + i * 0.12,
      rate: 0.82,
    });
  }
  // * Light dust — reuse floor trash profile at low intensity (cheap pool particles).
  if (getSpawnTrashBurstRef() && cart.body && GameState.getRoundState().phase === "running") {
    const p = cart.body.translation();
    getSpawnTrashBurstRef()(
      { x: p.x, y: p.y - 0.35, z: p.z },
      Math.min(0.42, 0.18 + i * 0.35),
      "floor",
    );
  }
}

function npcBoostCooldownMs() {
  const rb = CONFIG.cart.ramBoost;
  return GameState.getRoundState()?.isSuddenDeath ? rb.cooldownSec * 500 : rb.cooldownSec * 1000;
}

function npcAimAngleDeg(npc, targetPos) {
  const p = npc.body.translation();
  const yaw = Simulation.yawFromQuaternion(npc.body.rotation());
  Simulation.setForwardRightFromYaw(yaw, ramBoostForwardXZ, ramBoostRightXZ);
  ramBoostToTargetXZ.set(targetPos.x - p.x, 0, targetPos.z - p.z);
  if (ramBoostToTargetXZ.lengthSq() < 1e-8 || ramBoostForwardXZ.lengthSq() < 1e-8) return Infinity;
  ramBoostToTargetXZ.normalize();
  ramBoostForwardXZ.normalize();
  return Math.acos(clamp(ramBoostForwardXZ.dot(ramBoostToTargetXZ), -1, 1)) * (180 / Math.PI);
}

/** Gary's fight is tuned around a fresh roll every frame. Everyone else rolls once per opportunity. */
function npcTakesChance(npc, key, nowMs, chance) {
  return getGaryFight() ? Math.random() < chance : rollNpcChance(npc, key, nowMs, chance);
}

/**
 * @param {number} nowMs
 * @param {ReturnType<typeof createCart>} npc
 */
function maybeTriggerNpcOpportunisticRamBoost(nowMs, npc) {
  const rb = CONFIG.cart.ramBoost;
  const ncfg = rb.npc;
  if (!rb.enabled || !ncfg.enabled || !npc?.body) return;
  if (npc.respawnAtMs != null || npc.isSuddenDeathSpectator || npc.isChargingBoost) return;
  if (nowMs <= npc.ramBoostActiveUntilMs || nowMs - npc.lastRamBoostTimeMs < npcBoostCooldownMs()) return;

  const p = npc.body.translation();
  // * Never boost/charge while still on a spawn booth or while actively reversing
  // * (nitroForward is false in reverse, so firing wastes cooldown + plays SFX in reverse).
  if (Simulation.isOnSpawnBooth(p) || nowMs < (npc.aiReverseUntilMs || 0)) return;

  const driveIntent = npc.aiDriveIntent;
  // Near the ring the steering controller makes short defensive rams. An
  // independent boost at a passing rival would override the approach brakes.
  const zone = getBlueLightView();
  if (zone && Math.hypot(p.x - zone.zoneX, p.z - zone.zoneZ) < CONFIG.modes.blueLightSpecial.radiusM + 5) return;
  if (driveIntent === "escape" || driveIntent === "recover") {
    const direction = npc.aiBoostDirection;
    const aimLimit = Math.max(
      12,
      getBoostAlignmentAngleDeg(ncfg.alignmentAngleDeg ?? 40, getActiveAiDifficulty()),
    );
    if (
      direction
      && !npcBoostPathIsUnsafe(p, direction)
      && npcAimAngleDeg(npc, direction) <= aimLimit
    ) {
      triggerRamBoost(npc, nowMs, { instant: true });
    }
    return;
  }

  const netSlots = Netcode.getNetSlots();
  const rush = getCheckoutRush();
  const diff = getActiveAiDifficulty();
  let nearestTarget = null;
  let nearestTargetIndex = -1;
  let nearestD2 = Infinity;
  let nearestIsHuman = false;
  for (let i = 0; i < allCarts.length; i += 1) {
    const o = allCarts[i];
    if (o === npc || !o?.body || o.respawnAtMs != null || o.isSuddenDeathSpectator) continue;
    if (rush && !rush.canRamBoost(npc.slotIndex, i, diff)) continue;
    const op = o.body.translation();
    if (op.y < CONFIG.fall.yThreshold) continue;
    if (Simulation.isOnSpawnBooth(op) || Math.abs(op.y - p.y) > NPC_TARGET_MAX_VERTICAL_DELTA_M) continue;
    const d2 = (op.x - p.x) ** 2 + (op.z - p.z) ** 2;
    if (d2 < nearestD2) {
      nearestD2 = d2;
      nearestTarget = o;
      nearestTargetIndex = i;
      const slot = netSlots?.[i];
      nearestIsHuman = slot?.kind === "human" && !!slot?.connId;
    }
  }
  if (!nearestTarget) return;

  const op = nearestTarget.body.translation();
  const dist = Math.sqrt(nearestD2);
  if (dist < ncfg.minTargetDistance || dist > ncfg.maxTargetDistance || npcBoostPathIsUnsafe(p, op)) return;

  let aimSlackDeg = 0;
  if (!nearestIsHuman) {
    if (!npcTakesChance(npc, "ram", nowMs, npc.aiPersonality?.npcRamCommitChance ?? 0.25)) return;
  } else if (Netcode.detectGameMode() === "solo") {
    const solo = Simulation.getSoloRubberbandFactors(netSlots);
    aimSlackDeg = solo.aimSlackDeg;
    const commit = resolveNpcHumanBoostCommit({
      nitroMul: solo.nitroMul,
      edgeBias: Simulation.getEdgeVictimBias(op.x, op.z),
      botEdgeBias: Simulation.getEdgeVictimBias(p.x, p.z),
      dist,
      difficulty: diff,
      cfg: ncfg,
    }).commit * (getGaryFight() ? 1 : getDifficultyMods(diff).humanBoostCommitMul);
    if (!npcTakesChance(npc, "human", nowMs, commit)) return;
  }

  const angleDeg = npcAimAngleDeg(npc, op);
  const aimLimit = Math.max(
    12,
    getBoostAlignmentAngleDeg(ncfg.alignmentAngleDeg ?? 40, diff) + aimSlackDeg,
  );
  // * Charged attacks use their own difficulty envelope (Easy 20° < Medium 25° < Hard 30°),
  // * so do not pre-clip Hard's 30° charge cone with its tighter instant-nitro aimLimit.
  const isChargedAttack = resolveNpcBoostMode(dist, angleDeg, diff) === "charge";
  if (!isChargedAttack && angleDeg > aimLimit) return;
  npc.aiDriveIntent = isChargedAttack ? "attack" : "chase";

  if (isChargedAttack) {
    triggerRamBoost(npc, nowMs);
    if (npc.isChargingBoost) npc.npcBoostChargeTargetSlotIndex = nearestTargetIndex;
    return;
  }
  triggerRamBoost(npc, nowMs, { instant: true });
}

/**
 * Host-only rare NPC hop: dodge an approaching rammer, or juke near a void edge.
 * Mirrors maybeTriggerNpcOpportunisticRamBoost safety (no hop-suicide into holes).
 *
 * @param {number} nowMs
 * @param {ReturnType<typeof createCart>} npc
 */
function maybeTriggerNpcOpportunisticHop(nowMs, npc) {
  const hopCfg = CONFIG.cart.hop;
  const ncfg = hopCfg?.npc;
  if (!hopCfg || !ncfg?.enabled) return;
  if (!npc?.body || npc.respawnAtMs != null || npc.isSuddenDeathSpectator) return;
  if (GameState.getRoundState().phase !== "running") return;

  const cooldownMs = ncfg.cooldownMs ?? hopCfg.cooldownMs * 5;
  if (nowMs - (npc.lastHopAtMs || 0) < cooldownMs) return;

  const p = npc.body.translation();
  const lv = npc.body.linvel();
  const fallYThreshold = CONFIG.fall.yThreshold;
  // * Grounded-ish only — never hop while already falling / mid-air / on booth.
  if (p.y < fallYThreshold + 3) return;
  if (Simulation.isOnSpawnBooth(p)) return;
  if (Math.abs(lv.y) > 2.2) return;

  // * Near-hazard band (edge-save). Reuse the same keep-outs as nitro / reverse gates.
  let nearHazard = false;
  const edgeProx = ncfg.edgeProximityM ?? 3.2;
  nearHazard = Simulation.isNpcNearHazardEdge(p.x, p.z, edgeProx);
  // * Classic outer rim (not in hazard helper — only center hole / level voids).
  if (
    !nearHazard
    && !Simulation.isBackroomsArenaActive?.()
    && !Simulation.isSquareArenaActive?.()
    && !Simulation.isOctagonArenaActive?.()
    && !Simulation.isRoundArenaActive?.()
    && CONFIG.record?.radius != null
  ) {
    const outer = CONFIG.record.radius - edgeProx;
    if (Math.hypot(p.x, p.z) > outer) nearHazard = true;
  }

  // * Don't hop when the forward path already crosses a square void (Backrooms).
  // * Pure-Y hop won't change XZ, but airborne carts steer less and can coast in.
  const yaw = Simulation.yawFromQuaternion(npc.body.rotation());
  Simulation.setForwardRightFromYaw(yaw, ramBoostForwardXZ, ramBoostRightXZ);
  if (ramBoostForwardXZ.lengthSq() > 1e-8) {
    ramBoostForwardXZ.normalize();
    const lookX = p.x + ramBoostForwardXZ.x * 4;
    const lookZ = p.z + ramBoostForwardXZ.z * 4;
    if (Simulation.findBlockingSquareHole(p.x, p.z, lookX, lookZ, 0.35)) {
      return;
    }
  }

  if (!nearHazard && !GameState.getRoundState().isSuddenDeath && showOffHop(npc, allCarts?.[npc.aiTarget?.humanSlot], p, lv, nowMs)
    && !Simulation.isNpcNearHazardEdge(p.x + lv.x * .45, p.z + lv.z * .45, edgeProx)) {
    triggerHop(npc, nowMs);
    return;
  }

  const minD = ncfg.minThreatDistance ?? 2.4;
  const maxD = ncfg.maxThreatDistance ?? 7.5;
  const minD2 = minD * minD;
  const maxD2 = maxD * maxD;
  const alignMin = getHopAlignmentDotMin(ncfg.alignmentDotMin ?? 0.35, getActiveAiDifficulty());
  const minThreatSpeed = ncfg.minThreatSpeed ?? 6;
  const hard = isHardTactics(getActiveAiDifficulty());

  let threatened = false;
  for (let i = 0; i < allCarts.length; i += 1) {
    const o = allCarts[i];
    if (o === npc || !o?.body || o.respawnAtMs != null || o.isSuddenDeathSpectator) continue;
    const op = o.body.translation();
    if (op.y < fallYThreshold) continue;
    if (Simulation.isOnSpawnBooth(op) || Math.abs(op.y - p.y) > NPC_TARGET_MAX_VERTICAL_DELTA_M) continue;
    const dx = p.x - op.x;
    const dz = p.z - op.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2 || d2 > maxD2) continue;
    const ov = o.body.linvel();
    const spd = Math.hypot(ov.x, ov.z);
    // * Hard: defensive hop vs boosting closer — lower speed gate when they are boosting.
    const boosting = hard && nowMs <= (o.ramBoostActiveUntilMs || 0);
    const speedGate = boosting ? Math.min(minThreatSpeed, 3.5) : minThreatSpeed;
    if (spd < speedGate) continue;
    // * Threat velocity points roughly toward us.
    const invDist = 1 / Math.sqrt(d2);
    const toNpcX = dx * invDist;
    const toNpcZ = dz * invDist;
    const vLen = spd || 1;
    const vDot = (ov.x / vLen) * toNpcX + (ov.z / vLen) * toNpcZ;
    if (vDot < alignMin) continue;
    threatened = true;
    break;
  }

  if (!threatened) return;

  const baseChance = ncfg.chance ?? 0.11;
  const edgeChance = getEdgeSaveHopChance(ncfg.edgeSaveChance ?? 0.18, getActiveAiDifficulty());
  if (!npcTakesChance(npc, "hop", nowMs, nearHazard ? edgeChance : baseChance)) return;

  triggerHop(npc, nowMs);
}

  return {
    triggerImpactPulse,
    triggerLocalRamShake,
    triggerLocalHitTaken,
    pulseLocalHitDirectionVignette,
    _playerAccentFromHud,
    squashCartsOnImpact,
    onLocalKoConfirm,
    onLocalKillConfirm,
    onLocalDoomed,
    onArenaKoFlash,
    onBossImpact,
    triggerSpillNetcode,
    presentSpillBonusAward,
    startNpcChargeSfx,
    stopChargeSfxForCart,
    stopAllChargeSfx,
    scheduleRespawn,
    scheduleStuckRespawn,
    makeNameLabel,
    updateNameLabels,
    positionNameLabels,
    bootstrapSessionCarts,
    destroySessionCarts,
    getAiAxis,
    triggerRamBoost,
    onBoostRelease,
    onBoostCancel,
    isCartGrounded,
    attemptLocalHop,
    drainBufferedLocalHop,
    triggerHop,
    onHopLand,
    maybeTriggerNpcOpportunisticRamBoost,
    maybeTriggerNpcOpportunisticHop,
    localCartForConnId,
    teleportCartToSpawn,
    updateCartMaterialsFromSlots,
    updateHudColorsFromSlots,
    setSlotsWarmupCtx,
    // Juice state accessors (visualDeps / game loop)
    getKillFlash: () => killFlash,
    getImpactPulse: () => impactPulse,
    getHitStop: () => hitStop,
    getAllCarts: () => allCarts,
    getNameLabels: () => nameLabels,
  };
}
