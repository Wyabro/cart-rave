import { createRamStudy } from "./ram-study.mjs";
import { DIRECTIVES } from "../../src/directives/directives.js";
import { getDirectiveMultiplier, setDirectiveModifiers } from "../../src/directives/directiveModifiers.js";
import { CONFIG } from "../../src/config.js";
import { stripLifeCargo } from "../../src/physics/spill.js";
import { gameStore, getRoundState, setRoundScores, setSuddenDeath } from "../../src/stores/gameStore.js";
import { RAPIER, getRapierBuild } from "../../src/physics/rapierInstance.js";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import {
  setSoloRubberbandActive,
  clearActiveCartContactsForCart,
  applyCartFrictionMode,
} from "../../src/simulation.js";
import { methods, colliderMethods, check, pose, fingerprint, missingAwards } from "./tape.mjs";

const SPILL_BONUS = Object.values(DIRECTIVES).find((d) => d.spillBonusPoints).spillBonusPoints;

export function settings() {
  return Object.values(DIRECTIVES)
    .flatMap((d) => d.overrides ?? [])
    .map(({ path }) => {
      const keys = path.split(".");
      const key = keys.pop();
      const obj = keys.reduce((o, k) => o[k], CONFIG);
      return { path, obj, key, base: obj[key], mul: getDirectiveMultiplier(path) };
    });
}

// Preserve the existing tape order and include any live tuning relative to
// the start of the recording, even though directives no longer edit CONFIG.
export function recordModifiers(config) {
  return config.map(({ path, obj, key, base }) => {
    const factor = getDirectiveMultiplier(path);
    const ratio = obj[key] === base ? factor : obj[key] * factor / base;
    return ratio === 1 ? null : ratio;
  });
}

function prepareFrame(f, world, carts, bySlot, config, awards) {
  for (let i = 0; i < config.length; i++) config[i].mul = f.modifiers?.[i] ?? 1;
  setDirectiveModifiers(config);
  function apply([slot, name, params, kind]) {
    if (kind === "shape") {
      if (!colliderMethods.includes(name)) throw Error("Unexpected collider operation");
      return world.getCollider(slot)[name](...params);
    }
    if (kind === "prop" && methods.includes(name))
      return world.getRigidBody(slot)[name](...params);
    if (!methods.includes(name)) throw Error("Unexpected body operation");
    const c = bySlot.get(slot);
    // Cart cargo updates always clear density and refresh mass in the same call.
    if (name === "setAdditionalMassProperties") c.collider.setDensity(0);
    c.body[name](...params);
    if (name === "setAdditionalMassProperties")
      c.body.recomputeMassPropertiesFromColliders(true);
  }
  f.ops.forEach(apply);
  // resetCartTransientState also clears JS contact history and restores
  // the collider friction when the respawn teleport completes.
  for (const [slot, name, , kind] of f.ops) {
    if (kind || name !== "setRotation") continue;
    const cart = bySlot.get(slot);
    clearActiveCartContactsForCart(cart);
    applyCartFrictionMode(cart, "normal");
  }
  carts.forEach((c, i) => {
    const delta = f.delta[i];
    Object.assign(c, delta);
    // Older recordings used this flag for human seats, including their
    // proportional boost duration and cooldown. Seat changes are deltas too.
    if (typeof delta?.driftEnabled === "boolean" && delta.humanDriver == null) {
      c.humanDriver = delta.driftEnabled;
    }
  });
  setRoundScores(f.scores);
  // Bots chase harder in Sudden Death.
  if (getRoundState().isSuddenDeath !== !!f.suddenDeath) setSuddenDeath(!!f.suddenDeath);
  const pendingAwards = new Set(awards.get(f));
  return function onSpill(c) {
    f.spillOps?.[c.slotIndex]?.forEach(apply);
    // Newer files list what the spill changed. Checkout Rush keeps the remaining bags.
    if (!f.spillState) stripLifeCargo(c);
    c.spillBoostUntilMs = f.spills?.[c.slotIndex];
    for (const [slot, patch] of f.spillState?.[c.slotIndex] ?? [])
      Object.assign(bySlot.get(slot), patch);
    for (const slot of [...pendingAwards]) {
      const attacker = bySlot.get(slot);
      if (!attacker || attacker === c) continue;
      pendingAwards.delete(slot);
      // Match grantLifeCargo without loading the presentation modules.
      attacker.lifeCargoPoints = Math.min(CONFIG.cargo.fullScore,
        attacker.lifeCargoPoints + SPILL_BONUS);
      if (!attacker.isShattering && attacker.respawnAtMs == null) attacker.hasSpilled = false;
    }
  };
}

export function play(run, args, t, api, ai) {
  if (
    ![1, 2, 3, 4, 5, 6].includes(t.format) ||
    !t.frames.length ||
    t.variant !== getRapierBuild() ||
    t.version !== RAPIER.version() ||
    args.dt !== t.dt
  )
    throw Error("Incompatible replay");

  const world = RAPIER.World.restoreSnapshot(Uint8Array.from(t.snapshot));
  const eventQueue = new RAPIER.EventQueue(true);
  const carts = t.roster.map(([slotIndex, b, c]) => ({
    slotIndex,
    body: world.getRigidBody(b),
    collider: world.getCollider(c),
    replayWorld: world,
  }));
  const bySlot = new Map(carts.map((c) => [c.slotIndex, c]));
  const localCart = bySlot.get(t.local);
  const npcs = t.npcs.map((id) => bySlot.get(id));
  const original = settings();
  const config = original.map(({ path }) => ({ path, mul: 1 }));
  const awards = missingAwards(t, SPILL_BONUS);
  const prepare = (...args) => prepareFrame(...args, awards);
  const study = globalThis.replayRequest?.ramStudy ? createRamStudy(t, run, prepare, config) : null;
  const slots = carts.map((c) => ({
    kind: npcs.includes(c) ? "npc" : "human",
    connId: String(c.slotIndex),
  }));
  if (ai) setSoloRubberbandActive(!t.multiplayer);
  // The checkout belts follow the round clock. Older files did not record it.
  const liveStartedAtMs = gameStore.getState().roundStartedAtMs;
  if (t.startedAtMs) gameStore.getState().setRoundStartedAtMs(t.startedAtMs);
  const start = performance.now();
  try {
    for (const [index, f] of t.frames.entries()) {
      const onSpill = prepare(f, world, carts, bySlot, config);
      if (ai) {
        if (!f.reads) throw Error("No AI reads");
        ai.begin(f);
        setActiveAiDifficulty(f.difficulty);
      }
      const callbacks = {
        onCreditedRam: study?.credit,
        recordColliderHandles: args.callbacks.recordColliderHandles,
        boothColliderHandles: args.callbacks.boothColliderHandles,
        pitWallColliderHandle: args.callbacks.pitWallColliderHandle,
        bollardColliderHandles: args.callbacks.bollardColliderHandles,
        onSpill,
        onHostObjectiveStep() {
          for (const [slot, patch] of f.objective ?? []) {
            const c = bySlot.get(slot);
            if (c) Object.assign(c, patch);
          }
        },
        getAxis: () => ({ ...f.axis }),
        resolveCartForConn: (id) => bySlot.get(id),
        getAiAxis(now, c) {
          const [, axis, patch] = f.ai.find(([slot]) => slot === c.slotIndex);
          if (ai) {
            const computed = ai.getAiAxis(now, c, carts, slots);
            Object.assign(computed, ai.resolveNpcChargeHold(c, carts));
            for (const field of new Set([
              ...Object.keys(axis),
              ...Object.keys(computed),
            ])) {
              const same = axis[field] === computed[field]
                || Math.abs(axis[field] - computed[field]) <= (ai.tolerance ?? 0);
              if (!same)
                throw Error(
                  `Step ${index + 1} cart ${c.slotIndex} AI ${field} expected ${axis[field]} got ${computed[field]}`,
                );
            }
            // Within the tolerance, drive on with the recorded input so physics stays exact.
            return ai.tolerance ? axis : computed;
          }
          Object.assign(c, patch);
          return axis;
        },
      };
      run({
        world,
        eventQueue,
        allCarts: carts,
        localCart,
        npcs,
        remoteInputs: new Map(f.remote),
        dt: t.dt,
        now: f.now,
        roundNowMs: f.roundNowMs,
        isHost: true,
        callbacks,
      });
      const poses = carts.map(pose);
      for (const [i, c] of carts.entries())
        check(index + 1, c.slotIndex, f.poses[i], poses[i]);
      if (
        f.hash !== undefined &&
        fingerprint(carts, poses, f.scores) !== f.hash
      )
        throw Error("Gameplay state differs at step " + (index + 1));
      if (ai && ai.end() !== f.reads.length)
        throw Error("Unused NPC reads at step " + (index + 1));
      study?.capture(index, world, carts, localCart);
      api.steps = index + 1;
    }
    api.elapsedMs = performance.now() - start;
    if (study) globalThis.ramStudyRows = study.compare();
  } finally {
    gameStore.getState().setRoundStartedAtMs(liveStartedAtMs);
    setSuddenDeath(false);
    setDirectiveModifiers(original);
    eventQueue.free();
    world.free();
  }
}
