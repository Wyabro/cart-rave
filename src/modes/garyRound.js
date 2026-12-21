import { CONFIG, CART_COLORS } from "../config.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { captureCartsPhysicsPrevPoses, resetCartTransientState } from "../entities.js";
import { getCupMatch, recordGaryCheckpoint, recordGaryResult } from "../progression/shiftCups.js";
import { isRoundTimerExpired } from "../roundClock.js";
import { createGaryFight } from "./garyFight.js";
import { createGaryDisplay } from "./garyDisplay.js";

const SCALE = 1.48;
let fight = null;
let display = null;

export function getGaryFight() { return fight; }

export function clearGaryFight() {
  display?.dispose();
  display = null;
  fight = null;
}

// This cart lives only for one Solo session. Scale the round-cuboid hull
// along with the model, holding its contact plane and driving mass fixed.
function fitHull(cart, phase, plates = 2) {
  if (!cart?.collider) return;
  const { size, collider } = CONFIG.cart;
  const half = size.y/2 - collider.hyReduction;
  const y = half*SCALE;
  // The left crate is last to break. Keep the cleared flank exposed.
  const left = phase > 1 ? 1.22 : size.x/2;
  const right = phase === 2 && plates === 1 ? size.x/2 : left;
  const z = phase === 3 ? 1.36 : size.z/2;
  cart.collider.setShape(new RAPIER.RoundCuboid((left+right)*SCALE/2, y, z*SCALE, collider.roundRadius));
  cart.collider.setTranslationWrtParent({ x:(right-left)*SCALE/2, y:collider.localYOffset+y-half, z:0 });
}

export function prepareGary(cart) {
  if (!cart?.mesh) return;
  const { size, collider, visualOffset } = CONFIG.cart;
  const restY = size.y/2 - collider.hyReduction + collider.roundRadius - collider.localYOffset;
  cart.bossLift = (SCALE-1) * (restY+visualOffset);
  cart.mesh.userData.baseScale = cart.mesh.scale.x * SCALE;
  cart.mesh.scale.setScalar(cart.mesh.userData.baseScale);
  fitHull(cart, getCupMatch()?.phase ?? 1);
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
      for (let i=2; i<4; i++) {
        const cart = carts?.[i];
        if (cart?.mesh?.visible) cart.mesh.visible = false;
        if (cart?.body?.isEnabled()) cart.body.setEnabled(false);
      }
    }
    return true;
  }
  if (cup.outcome) return true;
  const gary = carts?.[1];
  if (!fight) {
    fight = createGaryFight(cup.phase, cup.difficulty);
    fight.savedPhase = fight.phase;
    fight.hullPlates = fight.plates;
    fitHull(gary, fight.phase);
    const scene = deps.getScene?.();
    if (scene && gary?.mesh) display = createGaryDisplay(scene, gary.mesh);
  }

  if (fight.phase !== fight.savedPhase || fight.hullPlates !== fight.plates) {
    fitHull(gary, fight.phase, fight.plates);
    fight.hullPlates = fight.plates;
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
  display?.update(fight, carts?.[0]?.body, gary?.body);
  return true;
}
