// Only the caller can start a match or advance a save. A skip, a lost WebGL
// context and a completed scene release the same gate exactly once.
import { getActiveGamepad } from "../input.js";
import { getCupTraits } from "../progression/shiftCups.js";
import { publicUrl } from "../utils/publicUrl.js";
import { audioStore } from "../stores/audioStore.js";
import { settingsStore } from "../stores/settingsStore.js";
import { cupShots, cupLines } from "./cupShots.js";
import { createCupSceneSound, prepareCupVoices } from "./cupSceneSound.js";
import { createCupSceneView } from "./cupSceneView.js";
import "./styles/cupScene.css";

let active = null;

// This cut uses a single temporary mix and embedded captions. Use the same
// input and cancellation gate as the live scenes. Never hold up a Cup save.
function playIdentityCut(dialog, reducedMotion, signal, finish) {
  const video = document.createElement("video");
  const slate = dialog.querySelector(".cs-slate");
  dialog.setAttribute("aria-label", "Kevin · Identity Theft");
  dialog.dataset.shot = "identity";
  slate.textContent = "IDENTITY THEFT";
  dialog.querySelector("canvas").replaceWith(video);
  const fallback = () => {
    if (signal.aborted || video.hidden) return;
    video.hidden = true;
    video.pause();
    slate.hidden = false;
    dialog.querySelector("b").textContent = "KEVIN";
    dialog.querySelector(".cs-words span").textContent = "I’ve had this color since I saw you with it. That’s identity theft.";
    dialog.querySelector("button").textContent = "Continue";
  };
  if (reducedMotion) return fallback();
  const volume = ({ isMuted, voiceVolume }) => {
    video.muted = isMuted;
    video.volume = Math.min(1, voiceVolume);
  };
  volume(audioStore.getState());
  const unsubscribe = audioStore.subscribe(volume);
  const play = () => {
    if (!document.hidden && !video.hidden) video.play().catch(() => { if (!document.hidden) fallback(); });
  };
  let timeout;
  const monitor = () => {
    clearTimeout(timeout);
    if (!document.hidden && !video.hidden) timeout = setTimeout(fallback, 8000);
  };
  signal.addEventListener("abort", () => {
    unsubscribe();
    clearTimeout(timeout);
    video.pause();
    video.removeAttribute("src");
    video.load();
  }, { once:true });
  document.addEventListener("visibilitychange", () => {
    monitor();
    if (document.hidden) video.pause();
    else play();
  }, { signal });
  video.addEventListener("playing", () => { if (!video.hidden) slate.hidden = true; }, { signal });
  video.addEventListener("timeupdate", monitor, { signal });
  video.addEventListener("ended", finish, { signal });
  video.addEventListener("error", fallback, { signal });
  video.playsInline = true;
  video.src = publicUrl("cinematics/identity-theft.mp4");
  monitor();
  play();
}

/**
 * @param {"opening"|"refreshments"|"road"|"award"|"principle"|"expression"|"travel"|"gary"|"loss"|"victory"|"late"|"refrigeration"|"identity"} scene
 * @param {{levelId?:string,retry?:boolean,losses?:number,phase?:number,rank?:number,signal?:AbortSignal}} [options]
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
  const shots = scene === "identity" ? [] : cupShots(scene, context);
  if (scene !== "identity" && !shots.length) return Promise.resolve(undefined);

  const dialog = document.createElement("dialog");
  dialog.id = "cr-cup-scene";
  dialog.dataset.scene = scene;
  dialog.setAttribute("aria-label", "Produce Problems");
  dialog.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="cs-slate" aria-live="polite">PRODUCE PROBLEMS</div>
    <div class="cs-title"></div>
    <p role="status" class="cs-words"><b></b><span></span></p>
    <button type="button" autofocus>Skip <small>Esc / A</small> ▶▶</button>`;
  const canvas = dialog.querySelector("canvas");
  const slate = dialog.querySelector(".cs-slate");
  if(shots[0]?.timeline)dialog.dataset.lift="true";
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
    const loadBudget = 14000;
    // Reserve the last second for the first frame after optional shader work.
    const warmDeadline = performance.now() + loadBudget - 1000;
    const loadingTimeout = setTimeout(finish, loadBudget);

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
          if (index === shots.length - 1 && shot.duration - elapsed < .24) dialog.dataset.leaving = "";
          const offset = elapsed - shot.at;
          if (!spoken && shot.line && offset >= 0) {
            spoken = true;
            const name = shot.line.split("_")[shot.line.startsWith("PP") || shot.line.startsWith("BR_") ? 1 : 0];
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
            prev = Math.max(prev, performance.now());
            sound?.cue(shot.id, 0, shot);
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
        sound = createCupSceneSound();
        if ((shots[index].timeline || shots[index].late || shots[index].manager || shots[index].dennis || scene === "refreshments" || scene === "road" || scene === "award" || scene === "opening" || scene === "principle" || scene === "expression") && entered) sound?.cue(shots[index].id, elapsed, shots[index]);
        if (spoken) sound?.voice(shots[index].voice, elapsed - shots[index].at);
      }
    }, { signal });

    try {
      dialog.showModal();
      raf = requestAnimationFrame(frame);
      if (scene === "identity") {
        clearTimeout(loadingTimeout);
        playIdentityCut(dialog, reducedMotion, signal, finish);
        return;
      }
      const lines = shots.filter(s=>s.tape!=null && s.line).map(s=>cupLines[s.line]);
      view = createCupSceneView(canvas, scene, {...context,lines});
      // A slow voice file must not hold up the game or change a running shot.
      const audio = new AbortController();
      const voiceTimeout = setTimeout(() => audio.abort(), 2500);
      signal.addEventListener("abort", () => {
        clearTimeout(voiceTimeout);
        audio.abort();
      }, { once: true });
      Promise.all([view.ready, prepareCupVoices(shots, audio.signal)]).then(async () => {
        if (signal.aborted) return;
        clearTimeout(voiceTimeout);
        if (view.warm && performance.now() < warmDeadline) {
          await view.warm(shots, signal, warmDeadline);
          if (signal.aborted) return;
        }
        clearTimeout(loadingTimeout);
        if (!document.hidden) sound = createCupSceneSound();
        ready = true;
      }).catch(failed);
    } catch (error) { failed(error); }
  }).finally(() => { active = null; });
  return active;
}
