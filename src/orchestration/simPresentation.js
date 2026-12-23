import { ramContactFeedback } from "../effects/ramApproach.js";

// Consume contacts synchronously. Cart identity is live, vector samples are owned
// by the event. Never defer physical debris creation past a physics step.
export function contactPresentation(effects) {
  return {
    onRamContact({ rammer, victim, intensity, boosted, clash, midpoint, fromX, fromZ, localCart, isHost }) {
      ramContactFeedback(rammer, victim, intensity, localCart, performance.now(), clash);
      const opts = { isBoosting: boosted };
      effects.playCollision?.(intensity, opts);
      if (midpoint) effects.spawnTrashBurst?.(midpoint, intensity, "cart", { ...opts, angle: Math.atan2(-fromZ, -fromX) });
      if (localCart === rammer) effects.onLocalRamImpact?.(intensity, boosted);
      else if (isHost && localCart === victim) {
        effects.onLocalHitTaken?.(intensity, boosted, fromX, fromZ, rammer.slotIndex);
      }
      effects.onCartImpactSquash?.(rammer, victim, intensity, fromX, fromZ);
      if (!isHost && typeof rammer.slotIndex === "number" && typeof victim.slotIndex === "number") {
        effects.noteOptimisticCollisionFx?.(rammer.slotIndex, victim.slotIndex, rammer.slotIndex);
      }
    },
    onEnvironmentImpact({ cart, intensity, position, type, landed }) {
      if (type === "floor") {
        if (!landed) {
          effects.playFloorImpact?.(intensity);
          effects.spawnTrashBurst?.(position, intensity, "floor");
        }
      } else {
        if (type === "clang") effects.playEdgeImpact?.(intensity);
        effects.spawnTrashBurst?.(position, intensity, "edge");
      }
      effects.onCartImpactSquash?.(null, cart, intensity, 0, 0, type);
    },
  };
}
