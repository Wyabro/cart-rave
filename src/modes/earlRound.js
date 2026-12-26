import { CONFIG, CART_COLORS } from "../config.js";
import { settingsStore } from "../stores/settingsStore.js";
import { captureCartsPhysicsPrevPoses, resetCartTransientState } from "../entities.js";
import { getCupMatch, recordBossCheckpoint, recordBossResult } from "../progression/shiftCups.js";
import { isRoundTimerExpired } from "../roundClock.js";
import { silhouetteWarmup } from "../effects/cameraView.js";
import { fitBossHull, scaleBoss } from "./bossHull.js";
import { createEarlFight } from "./earlFight.js";
import { createEarlDisplay } from "./earlDisplay.js";
import { getEarlScale } from "./earlRig.js";

let fight = null;
let display = null;

export const getEarlFight = () => fight;

export function clearEarlFight() {
  display?.dispose();
  display = null;
  fight = null;
}

function fitEarlCollider(cart, phase, scale) {
  const side = phase === 3 ? 1.16 : CONFIG.cart.size.x/2;
  fitBossHull(cart, side, side, CONFIG.cart.size.z/2, scale);
}

function resize(cart, phase, scale) {
  if (!scaleBoss(cart, scale)) return;
  fitEarlCollider(cart, phase, scale);
}

export function prepareEarl(cart) {
  resize(cart, getCupMatch()?.phase ?? 1, getEarlScale(getCupMatch()?.phase ?? 1));
  const scene = cart?.mesh?.parent;
  if (!scene) return;
  // Compile the see-through finish behind the loading screen.
  const warm = silhouetteWarmup(cart.mesh);
  scene.add(warm.group);
  const release = () => {
    cart.mesh?.removeEventListener?.("removed", release);
    warm.dispose();
  };
  cart.mesh.addEventListener("removed", release);
}

// Put him back on the open roof, away from the player and the launch vents.
function recover(cart, p) {
  resetCartTransientState(cart);
  const side = p.z >= 0 ? -1 : 1;
  cart.body.setTranslation({ x:p.x < 0 ? 9 : -9, y:1, z:side*11 }, true);
  cart.body.setRotation({ x:0, y:side < 0 ? 1 : 0, z:0, w:side < 0 ? 0 : 1 }, true);
  captureCartsPhysicsPrevPoses([cart]);
}

export function stepEarlFight(carts, dt) {
  if (!fight) return;
  fight.step(carts, dt, CONFIG.fall.entryYThreshold, recover);
  const earl = carts?.[1];
  const grown = fight.phaseStart > 0 ? getEarlScale(fight.phase, fight.time-fight.phaseStart, !!fight.still) : fight.hullScale;
  if (earl && (grown !== fight.colliderScale || fight.phase !== fight.colliderPhase)) {
    fitEarlCollider(earl, fight.phase, grown);
    fight.colliderScale = grown;
    fight.colliderPhase = fight.phase;
  }
}

/** The fixed step only decides gameplay. Report from the host frame. */
export function updateEarlRound(deps, carts, round, nowMs, durationMs) {
  const cup = getCupMatch();
  if (cup?.boss !== "earl" || deps.detectGameMode?.() !== "solo") return false;
  const earl = carts?.[1];
  if (round.phase !== "running") {
    if (fight) clearEarlFight();
    if (round.phase === "countdown") {
      // A pause-menu restart re-enables all four old slot bodies.
      for (let i=2; i<4; i++) {
        const cart = carts?.[i];
        if (cart?.mesh?.visible) cart.mesh.visible = false;
        if (cart?.body?.isEnabled()) cart.body.setEnabled(false);
      }
      const stock = earl?.mesh?.userData.bossStockScale;
      if (stock && earl.mesh.userData.baseScale !== stock*getEarlScale(cup.phase)) resize(earl, cup.phase, getEarlScale(cup.phase));
    }
    return true;
  }
  if (cup.outcome) return true;
  const still = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || settingsStore.getState().steadyCamera;
  if (!fight) {
    fight = createEarlFight(cup.phase, cup.difficulty);
    fight.savedPhase = fight.phase;
    fight.feltImpact = 0;
    fight.still = still;
    fight.hullScale = getEarlScale(fight.phase);
    fight.colliderScale = fight.hullScale;
    fight.colliderPhase = fight.phase;
    resize(earl, fight.phase, fight.hullScale);
    const scene = deps.getScene?.();
    if (scene && earl?.mesh) display = createEarlDisplay(scene, earl);
  }
  fight.still = still;
  const grown = fight.phaseStart > 0 ? getEarlScale(fight.phase, fight.time-fight.phaseStart, still) : fight.hullScale;
  if (grown !== fight.hullScale || fight.phase !== fight.savedPhase) {
    scaleBoss(earl, grown);
    fight.hullScale = grown;
  }
  if (fight.impact.count !== fight.feltImpact) {
    fight.feltImpact = fight.impact.count;
    deps.onGaryImpact?.(fight.impact);
  }
  if (fight.phase > fight.savedPhase) {
    fight.savedPhase = fight.phase;
    recordBossCheckpoint({ attemptId:cup.id, phase:fight.phase });
  }
  // The clock waits for a cart that is already on its way down.
  if (fight.terminal || (!fight.isFalling() && isRoundTimerExpired(round.startedAtMs, durationMs, nowMs))) {
    const { won, clean, trick } = fight.terminal ?? { won:false, clean:false, trick:false };
    if (won && earl?.mesh) {
      const scene = deps.getScene?.();
      if (scene) deps.triggerCartShatter?.(earl, scene, CART_COLORS.blue.hex);
    }
    recordBossResult({ attemptId:cup.id, phase:fight.phase, won, clean, trick });
    clearEarlFight();
    deps.addScore(won ? 0 : 1, 1);
    deps.endRound();
    return true;
  }
  display?.update(fight, carts?.[0]?.body, earl?.body, nowMs);
  return true;
}
