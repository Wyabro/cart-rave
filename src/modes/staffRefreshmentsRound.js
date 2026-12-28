// staffRefreshmentsRound.js — CH1-W4B lifecycle coordinator for Match 5 ("Staff Refreshments").
// Mirrors garyRound.js: isolates all Match 5 state/visuals to Solo Cup matchIndex === 4 so
// Match 2, ordinary Solo/Friends Blue Light Special, and Gary fight remain 100% untouched.

import { Light } from "three";
import { getCupMatch } from "../progression/shiftCups.js";
import { createStaffRefreshments } from "./staffRefreshments.js";
import { createStaffRefreshmentsVisuals } from "./staffRefreshmentsVisuals.js";

/** @type {ReturnType<typeof createStaffRefreshments> | null} */
let engine = null;
/** @type {ReturnType<typeof createStaffRefreshmentsVisuals> | null} */
let visuals = null;
let activeAttemptId = null;

/** True only when the active session is Solo Cup Match 5 (Staff Refreshments). */
export function isStaffRefreshmentsActive(gameMode = "solo") {
  if (gameMode !== "solo") return false;
  const cup = getCupMatch();
  return Boolean(cup && !cup.boss && cup.matchIndex === 4 && cup.levelId === "backrooms" && cup.rules === "blueLightSpecial");
}

export function getStaffRefreshments() {
  return engine;
}

export function getStaffRefreshmentsPeels() {
  return engine && engine.peels.length > 0 ? engine.peels : null;
}

/** @type {import("three").Light[]} */
let menuLights = [];

export function clearStaffRefreshments({ keepMenuLights = false } = {}) {
  for (const light of menuLights) light.removeFromParent();
  menuLights = [];
  // The menu renders the same arena. Preserve its warmed light count without
  // retaining props or game state. Session bootstrap and level swaps clear it.
  const root = visuals?.root;
  if (keepMenuLights && root?.parent) {
    menuLights = root.children.filter(child => child instanceof Light);
    for (const light of menuLights) {
      light.intensity = 0;
      root.parent.add(light);
    }
  }
  visuals?.dispose();
  visuals = null;
  engine?.clear();
  engine = null;
  activeAttemptId = null;
}

/** Only stage the visuals. Physics and event processing still begin at GO. */
export function prepareStaffRefreshmentsRound(scene, gameMode) {
  if (!scene || !isStaffRefreshmentsActive(gameMode) || visuals) return;
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  visuals = createStaffRefreshmentsVisuals(scene, { reducedMotion });
  activeAttemptId = getCupMatch().id;
}

export function warmStaffRefreshmentsProps() {
  return !engine && visuals ? visuals.warmProps() : null;
}

/** Fixed 60 Hz physics step (called from loopDeps onHostObjectiveStep). */
export function stepStaffRefreshments(carts, dt) {
  engine?.step(carts, dt);
}

/**
 * Per-frame host/visual synchronization (called from frameVisuals after updateBlueLight).
 * @param {import("three").Scene | null | undefined} scene
 * @param {Array<any>} carts
 * @param {{ phase?: string } | null | undefined} round
 * @param {{ variant?: string | null, index: number, zoneX: number, zoneZ: number, closingShift?: boolean } | null} blueLightView
 * @param {number} dt
 * @param {boolean} [reducedMotion]
 */
export function updateStaffRefreshmentsRound(scene, carts, round, blueLightView, dt, reducedMotion = false) {
  const cup = getCupMatch();
  const want = Boolean(
    cup
    && !cup.boss
    && cup.matchIndex === 4
    && blueLightView?.variant === "staffRefreshments"
    && round?.phase === "running",
  );
  if (!want) {
    // Replay and podium were warmed with the match lights. Removing them here
    // recompiles the arena during the shots. Reset dims them until cart teardown.
    // A pause restart also reuses the same carts without a second warm-up.
    const keepLights = round?.phase === "lobby" || round?.phase === "countdown" || round?.phase === "podium";
    if (visuals && cup?.id === activeAttemptId && keepLights) {
      if (engine) {
        engine.clear();
        engine = null;
        visuals.reset();
      }
      return;
    }
    if (engine || visuals) clearStaffRefreshments();
    return;
  }
  if (activeAttemptId !== cup.id) clearStaffRefreshments();
  if (!engine) {
    engine = createStaffRefreshments(cup.difficulty);
    activeAttemptId = cup.id;
  }
  engine.syncZone(blueLightView);
  if (scene && !visuals) {
    visuals = createStaffRefreshmentsVisuals(scene, { reducedMotion });
  }
  visuals?.update(engine, carts, dt, reducedMotion);
}
