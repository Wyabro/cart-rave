// Accessory rigs are presentation state. Keep them out of physics, net slots
// and the material cache. The cart root survives a shatter and a respawn.
import { createCupActor, replacesCargo } from "./cupCast.js";
import { cargoFillLevelFor } from "../physics/spill.js";
import { createCupCargo } from "../effects/cupDebris.js";

/** @type {Map<string, "karen" | "kevin" | "wayne" | "gary" | "greg" | "earl">} */
const rivals = new Map([["Karen", "karen"], ["Kevin", "kevin"], ["Wayne", "wayne"], ["Gary", "gary"], ["Greg", "greg"], ["Earl", "earl"]]);
const actors = new WeakMap();

export function disposeCupActor(cart) {
  const actor = actors.get(cart);
  if (!actor) return;
  if (actor.bay) actor.bay.scale.y = actor.bayScale;
  if (actor.cargo) {
    actor.cargo.dispose();
    if (actor.stock) actor.stock.visible = actor.stockVisible && cart.lifeCargoPoints !== 0;
  }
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

/** Return true when Kevin should copy the player's facial expression. */
export function updateCupActor(cart, slot, index, round, traits, retry, now, dt, reducedMotion) {
  const mesh = cart?.mesh;
  const uniform = slot?.kind === "human" ? slot.uniform || "" : "";
  const id = slot?.kind === "human" && (traits || uniform) ? "player"
    : traits && slot?.kind === "npc" && rivals.get(slot.name);
  if (!mesh || !id) {
    disposeCupActor(cart);
    return false;
  }
  if (cart.isShattering || cart.respawnAtMs != null || cart.isSuddenDeathSpectator || !mesh.visible) return false;

  const isRave = !!mesh.userData.isRaveGltf;
  const complaints = id === "karen" ? traits.complaints : 0;
  const imitation = id === "kevin" ? traits.imitation ?? 0 : 0;
  let actor = actors.get(cart);
  if (!actor || actor.id !== id || actor.uniform !== uniform || actor.tag !== !!traits || actor.rig.group.parent !== mesh || actor.isRave !== isRave
    || actor.complaints !== complaints || actor.imitation !== imitation || actor.reducedMotion !== reducedMotion) {
    disposeCupActor(cart);
    const liveCargo = id !== "player" && imitation < 4;
    const rig = createCupActor(id, { complaints, imitation, reducedMotion, isRave, liveCargo,
      ...(uniform && { uniform, tag: !!traits }) });
    rig.group.userData.isCupActor = true;
    mesh.add(rig.group);
    actor = { id, rig, uniform, tag: !!traits, hasTray: replacesCargo(uniform), isRave, complaints, imitation, reducedMotion, elapsed: 0, koUntil: 0 };
    if (rig.cargo) actor.cargo = createCupCargo(cart, rig.cargo, reducedMotion);
    actors.set(cart, actor);
  }
  actor.elapsed += dt;
  if (actor.cargo) {
    // Stock visibility is reconciled before actors, including late GLB mounts.
    const stock = mesh.userData.themedBasketState?.wrapper ?? cart.cargoBay;
    if (stock) {
      if (stock !== actor.stock || stock.visible) actor.stockVisible = stock.visible;
      actor.stock = stock;
      stock.visible = false;
    }
    actor.cargo.update(cargoFillLevelFor(cart.lifeCargoPoints), dt, round.phase === "running");
  } else if (actor.hasTray) {
    // Player uniform trays retain the original customization behavior.
    const bay = mesh.userData.themedBasketState?.wrapper ?? cart.cargoBay;
    if (bay !== actor.bay) {
      if (actor.bay) actor.bay.scale.y = actor.bayScale;
      actor.bay = bay;
      actor.bayScale = bay?.scale.y;
    }
    if (bay) bay.scale.y = .38;
    actor.rig.setFill(cargoFillLevelFor(cart.lifeCargoPoints));
  }
  actor.rig.update(dt, round.phase === "lobby" ? now * .001 : actor.elapsed, reaction(cart, actor, round, index, now, retry));
  return imitation >= 5;
}
