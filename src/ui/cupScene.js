// Only the caller can start a match or advance a save. A skip, a lost WebGL
// context and a completed scene release the same gate exactly once.
import { getActiveGamepad } from "../input.js";
import { getCupTraits } from "../progression/shiftCups.js";
import { audioStore } from "../stores/audioStore.js";
import { settingsStore } from "../stores/settingsStore.js";
import { cupShots, cupLines } from "./cupShots.js";
import { createCupSceneSound, prepareCupVoices } from "./cupSceneSound.js";
import { createCupSceneView } from "./cupSceneView.js";
import "./styles/cupScene.css";

let active = null;

// A slow voice file must not hold up the game or change a running shot.
function loadStage(canvas, scene, context, shots, signal) {
  const lines = shots.filter(s => s.tape != null && s.line).map(s => cupLines[s.line]);
  const view = createCupSceneView(canvas, scene, { ...context, lines });
  const audio = new AbortController();
  const timeout = setTimeout(() => audio.abort(), 2500);
  signal.addEventListener("abort", () => {
    clearTimeout(timeout);
    audio.abort();
  }, { once: true });
  const loaded = Promise.all([view.ready, prepareCupVoices(shots, audio.signal)]);
  loaded.then(() => clearTimeout(timeout), () => clearTimeout(timeout));
  return { view, loaded };
}

// Only the first visit shares this signal. A replay always builds its own cast.
const introductions = new WeakMap();
function preloadExpression(intro, context, remaining) {
  const warmUntil = performance.now() + remaining * 1000 - 800;
  const shots = cupShots("expression", context);
  const canvas = document.createElement("canvas");
  const owner = new AbortController();
  const stage = loadStage(canvas, "expression", context, shots, owner.signal);
  const next = { canvas, shots, stage, owner, primed: false };
  introductions.set(intro, next);
  function discard() {
    if (!introductions.delete(intro)) return;
    owner.abort();
    stage.view.dispose();
  }
  intro.addEventListener("abort", discard, { signal: owner.signal });
  canvas.addEventListener("webglcontextlost", discard, { signal: owner.signal });
  stage.loaded.then(() => {
    if (!introductions.has(intro)) return;
    // Upload textures and draw the shadows once while the tape is still playing.
    // A slow load must never interrupt the live close-up that follows.
    if (performance.now() < warmUntil) stage.view.render(shots[0], 0, 0);
    next.primed = true;
  }).catch(discard);
}

/**
 * @param {"opening"|"refreshments"|"road"|"award"|"principle"|"expression"|"travel"|"gary"|"loss"|"victory"|"late"|"refrigeration"|"zeroTolerance"|"enhance"|"binder"|"motionSensor"|"stakeout"|"lockdown"|"arrest"|"codeBrown"|"earlLoss"|"earlVictory"|"paperTrail"} scene
 * @param {{levelId?:string,retry?:boolean,losses?:number,phase?:number,chapter?:number,rank?:number,signal?:AbortSignal,intro?:AbortSignal,isArenaReady?:()=>boolean,onHandoff?:(canvas:HTMLCanvasElement,reduced:boolean)=>void}} [options]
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
  };
  const { intro } = options;
  const next = scene === "expression" && intro ? introductions.get(intro) : null;
  if (next) {
    introductions.delete(intro);
    signal.addEventListener("abort", () => next.owner.abort(), { once: true });
  }
  const shots = next?.shots ?? cupShots(scene, context);
  if (!shots.length) return Promise.resolve(undefined);

  const dialog = document.createElement("dialog");
  dialog.id = "cr-cup-scene";
  dialog.dataset.scene = scene;
  const chapterLabel = shots[0].zeroTolerance || shots[0].night ? "Unauthorized Break" : "Produce Problems";
  dialog.setAttribute("aria-label", chapterLabel);
  dialog.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="cs-slate" aria-live="polite">${chapterLabel.toUpperCase()}</div>
    <div class="cs-title"></div>
    <p role="status" class="cs-words"><b></b><span></span></p>
    <button type="button" autofocus>Skip <small>Esc / A</small> ▶▶</button>`;
  const canvas = next?.canvas ?? dialog.querySelector("canvas");
  if (next) {
    canvas.setAttribute("aria-hidden", "true");
    dialog.querySelector("canvas").replaceWith(canvas);
    if (next.primed) dialog.dataset.shot = shots[0].id;
  }
  const slate = dialog.querySelector(".cs-slate");
  const title = dialog.querySelector(".cs-title");
  const speaker = dialog.querySelector("b");
  const subtitle = dialog.querySelector("span");
  const button = dialog.querySelector("button");
  document.body.append(dialog);

  active = new Promise(resolve => {
    let view = next?.stage.view, sound;
    let raf = 0, elapsed = 0, index = 0;
    let ready = false, entered = false, spoken = false, armed = false;
    let waitForArenaUntil = 0;
    let preload = scene === "opening" && !!intro;
    let prev = performance.now();
    const loadBudget = 14000;
    // Reserve the last second for the first frame after optional shader work.
    const warmDeadline = performance.now() + loadBudget - 1000;
    const loadingTimeout = setTimeout(finish, loadBudget);

    let handedOff = false;
    function finish() {
      if (signal.aborted) return;
      controller.abort();
      clearTimeout(loadingTimeout);
      cancelAnimationFrame(raf);
      try {
        sound?.stop(handedOff);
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
        if (ready && !document.hidden && (now >= waitForArenaUntil || options.isArenaReady?.())) {
          waitForArenaUntil = 0;
          if (entered) {
            elapsed += dt;
            // A cold shader compile can occupy the first frame. Never
            // advance past a line that has not even started playing.
            if (!spoken && shots[index].line && dt > .25) elapsed = Math.min(elapsed, shots[index].at);
          }
          if (elapsed >= shots[index].duration) {
            // Keep the 75-second opening on one clock. Discard excess
            // time after a stall so the new shot still gets its first frame.
            const carry = scene === "opening" && dt <= .25;
            elapsed = carry ? elapsed - shots[index].duration : 0;
            if (++index === shots.length) {
              // WebGL discards the back buffer after presentation. Redraw the
              // closing pose and copy it in the same task, before teardown.
              if (options.onHandoff) {
                const last = shots.at(-1);
                view.render(last, Math.max(0, last.duration - .001), 0);
                options.onHandoff(canvas, reducedMotion);
                handedOff = true;
              }
              return finish();
            }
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
          // The video is playing independently here, after the impact freeze.
          if (preload && shot.id === "offer" && elapsed >= 3.4 && !intro.aborted) {
            preload = false;
            try { preloadExpression(intro, context, shot.duration - elapsed); }
            catch (error) { console.warn("[Shift Cups] Break room preload unavailable", error); }
          }
          if (index === shots.length - 1 && shot.duration - elapsed < .24 &&
              !options.onHandoff && !introductions.get(intro)?.primed) dialog.dataset.leaving = "";
          const offset = elapsed - shot.at;
          if (!spoken && shot.line && offset >= 0) {
            spoken = true;
            const name = shot.line.split("_")[shot.line.startsWith("PP") || shot.line.startsWith("BR_") || shot.line.startsWith("UB") ? 1 : 0];
            speaker.textContent = name === "VHS" ? "NARRATOR" : name;
            subtitle.textContent = cupLines[shot.line];
            sound?.voice(shot.voice, offset);
          }
          if (shot.expression && !shot.line) {
            const silent = audioStore.getState().isMuted || !audioStore.getState().sfxVolume;
            const sip = silent && (shot.id === "coffee" ? elapsed < .64 || elapsed >= 1.54
              : shot.id === "welcome" && elapsed >= 1.6 && elapsed < 2.34);
            subtitle.textContent = sip ? "[Straw gurgles]" : "";
          }
          view.render(shot, elapsed, Math.min(dt, .1));
          if (cut) {
            if (scene !== "opening") prev = Math.max(prev, performance.now());
            sound?.cue(shot.id, elapsed, shot);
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
      view?.pause?.(document.hidden);
      if (document.hidden) {
        sound?.stop();
        sound = null;
      } else {
        sound?.stop();
        sound = createCupSceneSound();
        if ((shots[index].timeline || shots[index].zeroTolerance || shots[index].night || shots[index].late || shots[index].manager || shots[index].dennis || scene === "refreshments" || scene === "road" || scene === "award" || scene === "opening" || scene === "principle" || scene === "expression") && entered) sound?.cue(shots[index].id, elapsed, shots[index]);
        if (spoken) sound?.voice(shots[index].voice, elapsed - shots[index].at);
      }
    }, { signal });

    try {
      dialog.showModal();
      raf = requestAnimationFrame(frame);
      const stage = next?.stage ?? loadStage(canvas, scene, context, shots, signal);
      view = stage.view;
      stage.loaded.then(async () => {
        if (signal.aborted) return;
        if (view.warm && performance.now() < warmDeadline) {
          await view.warm(shots, signal, warmDeadline);
          if (signal.aborted) return;
        }
        clearTimeout(loadingTimeout);
        // A level swap can still be finishing its first expensive render.
        // Let that land on the slate instead of freezing the first line.
        // Never hold a skip or let a slow arena own the scene clock.
        if (options.isArenaReady && !options.isArenaReady()) {
          // On a one-shot retry the first arena draw can cover the entire title
          // or Gary's only line. Keep the slate skippable until the arena is ready.
          const maxWaitMs = options.retry && shots.length === 1 ? 4000 : 1200;
          waitForArenaUntil = Math.min(warmDeadline, performance.now() + maxWaitMs);
        }
        if (!document.hidden) sound = createCupSceneSound();
        ready = true;
        // Draw before the browser can paint the newly attached canvas empty.
        if (next?.primed && !document.hidden) {
          cancelAnimationFrame(raf);
          frame(performance.now());
        }
      }).catch(failed);
    } catch (error) { failed(error); }
  }).finally(() => { active = null; });
  return active;
}
