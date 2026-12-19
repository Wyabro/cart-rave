import { presentReplay } from "../camera.js";
import { playSfx, stopSfx } from "../audioManager.js";
import { playImpactAccent } from "../sfxSynth.js";
import { settingsStore } from "../stores/settingsStore.js";
import { composeShot, replayFrame } from "../ui/replayShots.js";
import { createReplayOverlay } from "../ui/replayOverlay.js";
import { clearCinematicImpacts } from "./cinematicImpacts.js";
import { buildReplayStage } from "./replayStage.js";
import { decodeReplay } from "./replayTape.js";

export const MATCH_REPLAY_MS = 6000;
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

export function createMatchReplay(scene, camera, arena, carts, slots, tape) {
  if (!scene?.isScene || !camera?.userData?.followState) return null;
  const film = decodeReplay(tape);
  if (!film) return null;
  clearCinematicImpacts();
  const stage = buildReplayStage(scene, carts, film);
  const overlay = createReplayOverlay(camera, arena, slots, film, stage);
  const cut = "abc"[film.cut];
  const music = "replay-" + cut;
  let soundtrack = null, knockout = null;
  let previous = -Infinity;

  function update(elapsed, world) {
    const { steadyCamera, impactFlashesEnabled } = settingsStore.getState();
    const still = steadyCamera || reducedMotion?.matches;
    const flashes = !still && impactFlashesEnabled;
    const t = elapsed / 1000;
    const frame = replayFrame(cut, t);
    // The last beat follows a surviving cart instead of holding a freeze frame.
    const lastFrame = film.ko ? 42 : replayFrame(cut, 6);
    const source = frame > 0 ? (frame * 42) / lastFrame : frame;
    const state = stage.pose(source, t, flashes, still);
    let lens;
    let label;
    if (still) {
      // Hold a single wide contact angle while the same clip plays.
      label = "REPLAY";
      lens = [stage.plus(stage.origin, 13, 9, 11), stage.origin, 61, 0, 0, 0];
    } else {
      label = composeShot(cut, t, frame, state, stage.plus, (eye, aim, fov, roll = 0, shift = 0, top = 0) => {
        lens = [eye, aim, fov, roll, shift, top];
      });
    }
    presentReplay(camera, world, label, t, ...lens);
    stage.draw(camera, frame, flashes);
    overlay.show(cut, t, frame, label, flashes);
    // Crossing cues, not per-frame triggers. Never play missed beats in a burst.
    if (previous === -Infinity && t < 0.25) soundtrack = playSfx(music, undefined, { volume: 0.83 });
    if (film.fall && previous < film.fall && frame >= film.fall && frame < film.fall + 3) {
      playImpactAccent("single", 0.74);
    }
    if (film.ko && previous < 42 && frame >= 42 && frame < 46) {
      knockout = playSfx("replay-ko", undefined, { volume: 0.83 });
    }
    previous = frame;
  }

  return {
    update,
    dispose() {
      stopSfx(music, soundtrack);
      stopSfx("replay-ko", knockout);
      stage.dispose();
      overlay.dispose();
    },
  };
}
