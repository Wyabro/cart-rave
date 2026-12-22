import { settingsStore } from "../stores/settingsStore.js";
import "./styles/interfaceMotion.css";

const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
export const enabled = () => !reduced?.matches && settingsStore.getState().impactFlashesEnabled !== false;
// End frames in interface.riv at 30 fps. Sample each clip just before its end
// so the selected tile, equipped badge and ready marker hold their final pose.
const endFrames = { focus: 27, press: 27, join: 34, ready: 34, score: 36, spill: 30, equipped: 14 };
const clips = new Map();
let loading;
let modeLoading;
const modeFrames = {
  ring: 100, point: 18, tier1: 18, tier2: 18, tier3: 18,
  normal: 34, stolen: 34, bagnormal: 16, bagstolen: 16, bank: 38,
};

// Each artboard has one reusable scratch renderer. Sample by elapsed time, then
// copy to the target so simultaneous ready stamps can run at different phases.
export async function getClip(name) {
  if (clips.has(name)) return clips.get(name);
  const load = url => import("./riveRuntime.js").then(mod => mod.loadAnimation(url));
  const { rive, file } = await (modeFrames[name]
    ? modeLoading ??= load(new URL("./modes.riv", import.meta.url)).catch(error => {
        modeLoading = undefined;
        throw error;
      })
    : loading ??= load(new URL("./interface.riv", import.meta.url)).catch(error => {
        loading = undefined;
        throw error;
      }));
  if (clips.has(name)) return clips.get(name);
  const art = file.artboardByName(name);
  const animation = new rive.LinearAnimationInstance(art.animationByName("play"), art);
  const buffer = document.createElement("canvas");
  buffer.width = art.bounds.maxX;
  buffer.height = art.bounds.maxY;
  const renderer = rive.makeRenderer(buffer);
  const end = (name.startsWith("tile") ? 17 : modeFrames[name] ?? endFrames[name]) / 30;
  const clip = {
    buffer,
    draw(seconds) {
      animation.time = Math.min(seconds, end - 0.0001);
      animation.apply(1);
      art.advance(0);
      renderer.clear();
      renderer.save();
      art.draw(renderer);
      renderer.restore();
      renderer.flush();
      rive.resolveAnimationFrame();
      return seconds < end;
    },
  };
  clips.set(name, clip);
  return clip;
}

export function clearCue(parent) {
  parent?.querySelector(".rive-cue")?.remove();
}

/** A slot lookup keeps a spill on the same player when the scoreboard reorders. */
export function playCue(parent, name, resolveSlot = null) {
  if (!parent || !enabled() || typeof CanvasRenderingContext2D === "undefined") return;
  const badge = name === "equipped";
  const tile = name.startsWith("tile");
  const keep = tile || badge || name === "ready" || name.startsWith("tier") || name === "normal" || name === "stolen";
  if (!badge) clearCue(parent);
  const canvas = document.createElement("canvas");
  canvas.className = badge ? "rive-badge" : "rive-cue";
  canvas.dataset.motion = tile ? "tile" : name;
  canvas.setAttribute("aria-hidden", "true");
  parent.append(canvas);
  getClip(name).then(clip => {
    if (!canvas.isConnected) return;
    const { buffer } = clip;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    const ctx = canvas.getContext("2d");
    const start = performance.now();
    function tick(now) {
      if (!canvas.isConnected) return;
      const target = resolveSlot ? resolveSlot() : parent;
      if (!target || !enabled()) return canvas.remove();
      if (canvas.parentNode !== target) target.append(canvas);
      try {
        const playing = clip.draw(Math.max(0, now - start) / 1000);
        ctx.clearRect(0, 0, buffer.width, buffer.height);
        ctx.drawImage(buffer, 0, 0);
        if (playing) requestAnimationFrame(tick);
        else if (!keep) canvas.remove();
      } catch {
        canvas.remove();
      }
    }
    tick(start);
  }).catch(() => canvas.remove());
  return canvas;
}
