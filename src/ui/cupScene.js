// Only the caller can start a match or advance a save. A skip, a lost WebGL
// context and a completed scene release the same gate exactly once.
import { getActiveGamepad } from "../input.js";
import { getCupTraits } from "../progression/shiftCups.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { settingsStore } from "../stores/settingsStore.js";
import { cupShots, cupLines } from "./cupShots.js";
import { createCupSceneSound, prepareCupVoices } from "./cupSceneSound.js";
import { createCupSceneView } from "./cupSceneView.js";
import "./styles/cupScene.css";

let active = null;

// Scenes open from black and close to black. Cuts inside a scene are hard.
const FADE_IN = .35, FADE_OUT = .3;

/**
 * @param {"opening"|"travel"|"gary"|"loss"|"victory"|"refrigeration"|"identity"} scene
 * @param {{levelId?:string,matchIndex?:number,retry?:boolean,losses?:number,phase?:number,rank?:number,signal?:AbortSignal}} [options]
 * @returns {Promise<void>}
 */
export function playCupScene(scene, options = {}) {
  if (options.signal?.aborted) return Promise.resolve(undefined);
  if (active) return active;
  const controller = new AbortController();
  const { signal } = controller;
  const settings = settingsStore.getState();
  const reducedMotion = !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const context = {
    ...options, ...getCupTraits(), reducedMotion, steady: settings.steadyCamera || reducedMotion,
    flashes: settings.impactFlashesEnabled && !reducedMotion,
    tier: getQualityTier(), bloom: settings.bloomEnabled,
  };
  const shots = cupShots(scene, context);
  if (!shots.length) return Promise.resolve(undefined);

  const dialog = document.createElement("dialog");
  dialog.id = "cr-cup-scene";
  dialog.setAttribute("aria-label", scene === "identity" ? "Kevin · Identity Theft" : "Produce Problems");
  dialog.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="cs-slate" aria-live="polite">PRODUCE PROBLEMS</div>
    <div class="cs-title"></div>
    <p role="status" class="cs-words"><b></b><span></span></p>
    <button type="button" autofocus>Skip <small>Esc / A</small> ▶▶</button>`;
  const canvas = /** @type {HTMLCanvasElement} */ (dialog.querySelector("canvas"));
  const slate = dialog.querySelector(".cs-slate");
  const title = dialog.querySelector(".cs-title");
  const speaker = dialog.querySelector("b");
  const subtitle = dialog.querySelector("span");
  const button = dialog.querySelector("button");
  document.body.append(dialog);

  active = new Promise(resolve => {
    let view, sound;
    let raf = 0, elapsed = 0, index = 0;
    let ready = false, entered = false, spoken = false, armed = false;
    let prev = performance.now();
    const loadingTimeout = setTimeout(finish, 14000);

    function finish() {
      if (signal.aborted) return;
      controller.abort();
      clearTimeout(loadingTimeout);
      cancelAnimationFrame(raf);
      try {
        sound?.stop();
        view?.dispose();
      } finally {
        dialog.close();
        dialog.remove();
        resolve(undefined);
      }
    }
    function failed(error) {
      if (!signal.aborted) console.warn("[Shift Cups] Scene unavailable", error);
      finish();
    }
    function frame(now) {
      try {
        const pad = getActiveGamepad();
        const pressed = [0, 1, 9].some(id => pad?.buttons[id]?.pressed);
        if (!pressed) armed = true;
        else if (armed) return finish();
        const dt = Math.max(0, (now - prev) / 1000);
        prev = now;
        if (ready && !document.hidden) {
          if (entered) {
            elapsed += dt;
            // A cold shader compile can occupy the first frame. Never
            // advance past a line that has not even started playing.
            if (!spoken && shots[index].line && dt > .25) elapsed = Math.min(elapsed, shots[index].at);
          }
          if (elapsed >= shots[index].duration) {
            if (++index === shots.length) return finish();
            elapsed = 0;
            entered = spoken = false;
          }
          const shot = shots[index];
          const cut = !entered;
          if (cut) {
            entered = true;
            dialog.dataset.shot = shot.id;
            title.textContent = shot.title;
            subtitle.textContent = speaker.textContent = "";
          }
          const offset = elapsed - shot.at;
          if (!spoken && shot.line && offset >= 0) {
            spoken = true;
            const name = shot.line.split("_")[0];
            speaker.textContent = name;
            subtitle.textContent = cupLines[shot.line];
            sound?.voice(shot.voice, offset);
          }
          const opening = index ? 1 : elapsed / FADE_IN;
          const closing = index === shots.length - 1 ? (shot.duration - elapsed) / FADE_OUT : 1;
          view.render(shot, elapsed, Math.min(dt, .1), Math.max(0, Math.min(1, opening, closing)));
          if (cut) {
            prev = Math.max(prev, performance.now());
            sound?.cue(shot.id, shot.duration);
          }
          slate.remove();
        }
        raf = requestAnimationFrame(frame);
      } catch (error) { failed(error); }
    }

    options.signal?.addEventListener("abort", finish, { signal });
    button.addEventListener("click", finish, { signal });
    dialog.addEventListener("cancel", e => { e.preventDefault(); finish(); }, { signal });
    dialog.addEventListener("close", finish, { signal });
    canvas.addEventListener("webglcontextlost", finish, { signal });
    window.addEventListener("keydown", e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (["Escape", "Enter", "Space"].includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) finish();
      }
    }, { signal, capture: true });
    document.addEventListener("visibilitychange", () => {
      prev = performance.now();
      if (!ready) return;
      if (document.hidden) {
        sound?.stop();
        sound = null;
      } else {
        sound = createCupSceneSound(context);
        if (spoken) sound?.voice(shots[index].voice, elapsed - shots[index].at);
      }
    }, { signal });

    try {
      dialog.showModal();
      raf = requestAnimationFrame(frame);
      view = createCupSceneView(canvas, scene, context);
      // A slow voice file must not hold up the game or change a running shot.
      const audio = new AbortController();
      const voiceTimeout = setTimeout(() => audio.abort(), 2500);
      signal.addEventListener("abort", () => {
        clearTimeout(voiceTimeout);
        audio.abort();
      }, { once: true });
      Promise.all([view.ready, prepareCupVoices(shots, audio.signal)]).then(() => {
        if (signal.aborted) return;
        clearTimeout(voiceTimeout);
        clearTimeout(loadingTimeout);
        if (!document.hidden) sound = createCupSceneSound(context);
        ready = true;
      }).catch(failed);
    } catch (error) { failed(error); }
  }).finally(() => { active = null; });
  return active;
}
