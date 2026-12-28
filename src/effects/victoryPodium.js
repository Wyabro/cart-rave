import { podiumFoil } from "./contactFx.js";
import { rankPodiumSlots } from "../scoring/podiumOrder.js";
import { MathUtils } from "three";
import { playSfx, stopSfx } from "../audioManager.js";
import { PODIUM_WINNER_CAM_MS, presentVictoryStage } from "../camera.js";
import { ARENA_BY_ID } from "../levels/arenaCatalog.js";
import { displayCssColorForSlot } from "../orchestration/cartIdentity.js";
import { playPodiumCannon, playPodiumNote } from "../sfxSynth.js";
import { settingsStore } from "../stores/settingsStore.js";
import { createVictoryOverlay } from "../ui/victoryOverlay.js";
import { CANNON_POP, VICTORY_BURST, buildPodiumStage } from "./podiumStage.js";
import { getPodiumOptions } from "./podiumOptions.js";
import { clearPodiumTiltShift, updatePodiumTiltShift } from "./podiumTiltShift.js";

const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const NOTES = [.33, .52, .71, .90, 1.38, 1.444, 1.508, 1.572, 1.636, 1.7, 1.764, 1.828];
const REVEAL = .33;

export function createVictoryPodium(scene, camera, arena, winner, localIndex, fromReplay = false) {
  if (!scene?.isScene || !camera?.userData?.followState) return null;
  const draw = !Number.isInteger(winner);
  const celebrate = !draw && (localIndex < 0 || localIndex === winner);
  const venue = arena === "lastCheckout" ? "The Last Checkout" : ARENA_BY_ID[arena]?.displayName;
  const overlay = createVictoryOverlay();
  let podium, entries, headline, ribbon;
  let nextCue = 0;
  let nextNote = 0;
  let hopSound = null, hopPassed = false;
  let finished = false, fired = false;
  const launch = tips => podiumFoil(scene, tips);

  function update(elapsed, skipped, carts, slots, scores) {
    const { steadyCamera, impactFlashesEnabled } = settingsStore.getState();
    const still = steadyCamera || reducedMotion?.matches;
    const options = getPodiumOptions();
    const end = PODIUM_WINNER_CAM_MS / 1000;
    const t = skipped ? end : Math.min(end, elapsed / 1000);
    if (t < REVEAL && !still && !fromReplay) {
      clearPodiumTiltShift();
      overlay.show(t, null, null, false, impactFlashesEnabled, false);
      return;
    }
    // Accept a late score or name correction without restarting the shot.
    if (!entries || entries.some(e => e.score !== (scores?.[e.slot] ?? 0)
        || e.label !== slots?.[e.slot]?.name)) {
      entries = rankPodiumSlots(winner, scores).map(slot => {
        const label = slots?.[slot]?.name;
        return { slot, label, name: (label || "P" + (slot + 1)).toUpperCase(),
          score: scores?.[slot] ?? 0, color: displayCssColorForSlot(slots?.[slot]) };
      });
      podium?.dispose();
      podium = buildPodiumStage(scene, arena, entries, draw, celebrate ? winner : localIndex, options);
      document.body.classList.add("victory-podium");
      headline = draw ? (winner === "draw" ? "DRAW" : "ROUND COMPLETE") : entries[0].name + " WINS";
      ribbon = (venue || "Cart Clash").toUpperCase() + (draw ? "" : "    /    " + entries[0].score + " PTS");
    }
    const seconds = Math.max(0, (still || draw ? end : t) - REVEAL);
    const clockSeconds = still ? 0 : Math.max(0, elapsed / 1000 - REVEAL);
    const lift = podium.pose(seconds, carts, skipped ? 0 : t, still, clockSeconds);
    if (!draw && !celebrate && !finished) {
      while (nextCue < 2) {
        const at = CANNON_POP - (nextCue === 0 ? .5 : 0);
        if (t < at) break;
        if (!still && !skipped && t - at < .12) playPodiumCannon(nextCue === 1);
        nextCue++;
      }
    }
    if (hopSound != null && (skipped || still)) {
      stopSfx("victoryHop", hopSound);
      hopSound = null;
    }
    if (!hopPassed && t >= .77) {
      hopPassed = true;
      if (celebrate && !still && !skipped && t < .89) hopSound = playSfx("victoryHop");
    }
    // Finish the slide before the receipt covers the right side or bottom of the frame.
    const progress = MathUtils.smoothstep(t, end - .5, end);
    const results = skipped ? 1 : still ? Number(t >= end) : progress;
    presentVictoryStage(camera, podium.stage, lift, seconds, still || draw, results);
    const tiltStrength = still || skipped ? 1 : MathUtils.smoothstep(seconds, 0, .35);
    updatePodiumTiltShift(camera, podium.stage, podium.columns, {
      enabled: options.tiltShift,
      strength: tiltStrength,
    });
    if (finished) return;
    if (t >= end) {
      finished = true;
      overlay.dispose();
      return;
    }
    const fire = !fired && !skipped && impactFlashesEnabled !== false && t < VICTORY_BURST + .16;
    overlay.show(t, headline, ribbon, still, impactFlashesEnabled, celebrate, entries[0]?.color,
      celebrate && !still && t >= VICTORY_BURST ? podium.projectCannons?.(camera, fire ? launch : null) : null, t - VICTORY_BURST);
    if (t >= VICTORY_BURST) fired = true;
    // A suspended tab can skip several beats. Never replay them in a burst.
    if (celebrate && t >= NOTES[nextNote]) {
      while (t >= NOTES[nextNote]) nextNote++;
      if (t - NOTES[nextNote - 1] < .12) playPodiumNote(nextNote - 1);
    }
  }

  function dispose() {
    clearPodiumTiltShift();
    if (hopSound != null) stopSfx("victoryHop", hopSound);
    if (camera.view?.enabled) camera.clearViewOffset();
    overlay.dispose();
    podium?.dispose();
    document.body.classList.remove("victory-podium");
  }
  return { update, dispose };
}
