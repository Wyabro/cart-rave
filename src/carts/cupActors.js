// Accessory rigs are presentation state. Keep them out of physics, net slots
// and the material cache. The cart root survives a shatter and a respawn.
import { createCupActor } from "./cupCast.js";

/** @type {Map<string, "karen" | "kevin" | "wayne">} */
const rivals = new Map([["Karen", "karen"], ["Kevin", "kevin"], ["Wayne", "wayne"]]);
const actors = new WeakMap();

export function disposeCupActor(cart) {
  const actor = actors.get(cart);
  if (!actor) return;
  actor.rig.dispose();
  actors.delete(cart);
}

// Called only for an attributed KO. Changes to the score can also come from
// zone captures or grocery deliveries, so they cannot drive this reaction.
export function noteCupKnockout(attackerCart, now) {
  const actor = actors.get(attackerCart);
  if (actor) actor.koUntil = now + 1040;
}

function reaction(cart, actor, round, index, now, retry) {
  if (round.phase === "podium" && typeof round.winnerSlotIndex === "number") {
    return round.winnerSlotIndex === index ? "win" : "loss";
  }
  if (round.phase === "countdown" && retry) return "rematch";
  if (round.phase !== "running") return "idle";
  if (cart.fallEntryTimeMs != null) return "fall";
  if (actor.koUntil > now) return "ko";
  if (cart.lastRamTimeMs > 0 && now - cart.lastRamTimeMs < 510) return "hit";
  return "idle";
}

/** Return true when Kevin should copy Cart #128's facial expression. */
export function updateCupActor(cart, slot, index, round, traits, retry, now, dt, reducedMotion) {
  const mesh = cart?.mesh;
  const id = slot?.kind === "human" ? "player" : slot?.kind === "npc" && rivals.get(slot.name);
  if (!mesh || !id) {
    disposeCupActor(cart);
    return false;
  }
  if (cart.isShattering || cart.respawnAtMs != null || cart.isSuddenDeathSpectator || !mesh.visible) return false;

  const isRave = !!mesh.userData.isRaveGltf;
  const complaints = id === "karen" ? traits.complaints : 0;
  const imitation = id === "kevin" ? traits.imitation : 0;
  let actor = actors.get(cart);
  if (!actor || actor.id !== id || actor.rig.group.parent !== mesh || actor.isRave !== isRave
    || actor.complaints !== complaints || actor.imitation !== imitation || actor.reducedMotion !== reducedMotion) {
    disposeCupActor(cart);
    const rig = createCupActor(id, { complaints, imitation, reducedMotion, isRave });
    rig.group.userData.isCupActor = true;
    mesh.add(rig.group);
    actor = { id, rig, isRave, complaints, imitation, reducedMotion, elapsed: 0, koUntil: 0 };
    actors.set(cart, actor);
  }
  actor.elapsed += dt;
  actor.rig.update(dt, actor.elapsed, reaction(cart, actor, round, index, now, retry));
  return imitation >= 5;
}
