import { settingsStore } from "../stores/settingsStore.js";
import { CONFIG, CART_COLORS } from "../config.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { captureCartsPhysicsPrevPoses, resetCartTransientState } from "../entities.js";
import { getCupMatch, recordGaryCheckpoint, recordGaryResult } from "../progression/shiftCups.js";
import { isRoundTimerExpired } from "../roundClock.js";
import { createGaryFight } from "./garyFight.js";
import { silhouetteWarmup } from "../effects/cameraView.js";
import { createGaryAisle } from "./garyAisle.js";
import { createGaryDisplay } from "./garyDisplay.js";
import { getGaryPromotionScale, getGaryPhaseScale } from "./garyVisuals.js";
import { resetCartPulseScale } from "../animations.js";

let fight = null;
let display = null;
let aisle = null;

export function getGaryFight() { return fight; }

export function clearGaryFight() {
  display?.dispose();
  display = null;
  fight = null;
}

// This cart lives only for one Solo session. Scale the round-cuboid hull
// along with the model, holding its contact plane and driving mass fixed.
function fitHull(cart, phase, plates, scale) {
  if (!cart?.collider) return;
  const { size, collider } = CONFIG.cart;
  const half = size.y/2 - collider.hyReduction;
  const y = half*scale;
  // The left crate is last to break. Keep the cleared flank exposed.
  const left = phase > 1 ? 1.22 : size.x/2;
  const right = phase === 2 && plates === 1 ? size.x/2 : left;
  const z = phase === 3 ? 1.36 : size.z/2;
  cart.collider.setShape(new RAPIER.RoundCuboid((left+right)*scale/2, y, z*scale, collider.roundRadius));
  cart.collider.setTranslationWrtParent({ x:(right-left)*scale/2, y:collider.localYOffset+y-half, z:0 });
}

// Grow the model, its ride height and the hull in one step. Impact tweens
// return to userData.baseScale, so end any that began at the old size.
function resize(cart, phase, plates, scale) {
  const mesh = cart?.mesh;
  if (!mesh) return;
  const { size, collider, visualOffset } = CONFIG.cart;
  const restY = size.y/2 - collider.hyReduction + collider.roundRadius - collider.localYOffset;
  mesh.userData.garyStockScale ??= mesh.userData.baseScale ?? mesh.scale.x;
  cart.bossLift = (scale-1) * (restY+visualOffset);
  mesh.userData.baseScale = mesh.userData.garyStockScale * scale;
  resetCartPulseScale(mesh);
  fitHull(cart, phase, plates, scale);
}

export function prepareGary(cart) {
  const phase = getCupMatch()?.phase ?? 1;
  resize(cart, phase, 2, getGaryPhaseScale(phase));
  // Dress the store at spawn, behind the loading screen. It leaves with his cart.
  const scene = cart?.mesh?.parent;
  if (!scene || aisle?.owner === cart.mesh) return;
  const rawAisle = createGaryAisle(scene), warm = silhouetteWarmup(cart.mesh);
  scene.add(warm.group);
  let disposed = false;
  const onRemoved = () => {
    set.dispose();
  };
  const set = {
    ...rawAisle,
    owner: cart.mesh,
    dispose() {
      if (disposed) return;
      disposed = true;
      cart.mesh?.removeEventListener?.("removed", onRemoved);
      warm.dispose();
      rawAisle.dispose();
      if (aisle === set) aisle = null;
    },
  };
  aisle?.dispose();
  aisle = set;
  cart.mesh.addEventListener("removed", onRemoved);
}

// Gary's armor can rescue him. Return to a clear lane on the opposite side.
function recover(cart, p) {
  resetCartTransientState(cart);
  const side = p.z >= 0 ? -1 : 1;
  cart.body.setTranslation({ x:p.x < 0 ? -10 : 10, y:.8, z:side*9 }, true);
  cart.body.setRotation({ x:0, y:side < 0 ? 1 : 0, z:0, w:side < 0 ? 0 : 1 }, true);
  captureCartsPhysicsPrevPoses([cart]);
}

export function stepGaryFight(carts, dt) {
  fight?.step(carts, dt, CONFIG.fall.entryYThreshold, recover);
}

// The fixed step only decides gameplay. Deliver checkpoint/result changes
// from the host frame, outside collision callbacks, before the podium.
export function updateGaryRound(deps, carts, round, nowMs, durationMs) {
  const cup = getCupMatch();
  if (cup?.boss !== "gary" || deps.detectGameMode?.() !== "solo") return false;
  if (round.phase !== "running") {
    if (fight) clearGaryFight();
    // A pause-menu restart re-enables all four old slot bodies during
    // rematchResetWorld. Leave only the original pair on the floor.
    if (round.phase === "countdown") {
      aisle?.restock();
      for (let i=2; i<4; i++) {
        const cart = carts?.[i];
        if (cart?.mesh?.visible) cart.mesh.visible = false;
        if (cart?.body?.isEnabled()) cart.body.setEnabled(false);
      }
      // A retry can start in a smaller or larger phase than the last attempt.
      const gary = carts?.[1], stock = gary?.mesh?.userData.garyStockScale;
      if (stock && gary.mesh.userData.baseScale !== stock * getGaryPhaseScale(cup.phase)) prepareGary(gary);
    }
    return true;
  }
  if (cup.outcome) return true;
  const gary = carts?.[1];
  if (!fight) {
    fight = createGaryFight(cup.phase, cup.difficulty);
    fight.reducedMotion = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    fight.savedPhase = fight.phase;
    fight.feltImpact = 0;
    fight.hullPlates = fight.plates;
    fight.hullScale = getGaryPhaseScale(fight.phase);
    resize(gary, fight.phase, fight.plates, fight.hullScale);
    const scene = deps.getScene?.();
    if (scene && gary?.mesh) display = createGaryDisplay(scene, gary, carts[0], aisle?.wreck);
  }

  // A checkpoint starts at full size. Only a promotion during play grows him.
  const grown = fight.phaseStart > 0
    ? getGaryPromotionScale(fight, settingsStore.getState().steadyCamera) : fight.hullScale;
  if (grown !== fight.hullScale || fight.phase !== fight.savedPhase || fight.hullPlates !== fight.plates) {
    resize(gary, fight.phase, fight.plates, grown);
    fight.hullScale = grown;
    fight.hullPlates = fight.plates;
  }
  if (fight.impact.count !== fight.feltImpact) {
    fight.feltImpact = fight.impact.count;
    deps.onGaryImpact?.(fight.impact);
  }
  if (fight.phase > fight.savedPhase) {
    fight.savedPhase = fight.phase;
    recordGaryCheckpoint({ attemptId:cup.id, phase:fight.phase });
  }
  if (fight.terminal || isRoundTimerExpired(round.startedAtMs, durationMs, nowMs)) {
    const { won, bananaKO } = fight.terminal ?? { won:false, bananaKO:false };
    if (won && gary?.mesh) {
      const scene = deps.getScene?.();
      if (scene) deps.triggerCartShatter?.(gary, scene, CART_COLORS.green.hex);
    }
    recordGaryResult({ attemptId:cup.id, phase:fight.phase, won, bananaKO });
    clearGaryFight();
    deps.addScore(won ? 0 : 1, 1);
    deps.endRound();
    return true;
  }
  const smashed = aisle?.update(carts, nowMs, fight.reducedMotion || settingsStore.getState().steadyCamera);
  if (smashed === 0) deps.onGaryImpact?.({ ms:26, strength:.5 });
  display?.update(fight, carts?.[0]?.body, gary?.body, nowMs);
  return true;
}
