// One renderer for the desktop HUD. The game clock drives the Rive timelines.
// The DOM still owns the text, the powered-drift cue and the CSS fallback.
import Rive from "@rive-app/canvas-advanced";
import wasmUrl from "@rive-app/canvas-advanced/rive.wasm?url";

export async function createBoostDial() {
  const canvas = document.createElement("canvas");
  canvas.width = 440;
  canvas.height = 230;
  canvas.className = "hud-boost-rive";
  canvas.setAttribute("aria-hidden", "true");
  const [rive, response] = await Promise.all([
    Rive({ locateFile: () => wasmUrl }),
    fetch(new URL("./boost.riv", import.meta.url)),
  ]);
  if (!response.ok) throw new Error("Boost dial unavailable");
  const file = await rive.load(new Uint8Array(await response.arrayBuffer()));
  const art = file.defaultArtboard();
  const renderer = rive.makeRenderer(canvas);
  const clips = new Map(["charging", "charged", "active", "cooldown", "ready"].map(name =>
    [name, new rive.LinearAnimationInstance(art.animationByName(name), art)]));
  let lastState = "";
  let lastFrame = -1;
  let restoredAt = 0;

  return function paint(root, state, halfPct, now) {
    if (canvas.parentElement !== root) {
      canvas.remove();
      lastState = "";
    }
    if (state === "ready" && lastState !== "ready") restoredAt = lastState ? now : -Infinity;
    // The active clip empties in the opposite direction. A short sweep marks
    // recovery, then stops drawing until a new charge starts.
    const frame = state === "ready" ? Math.min(200, Math.floor((now - restoredAt) * 0.105))
      : state === "active" ? 200 - halfPct : halfPct;
    if (lastState === state && lastFrame === frame) return;
    const clip = clips.get(state);
    clip.time = Math.min(199.999, frame) / 60;
    clip.apply(1);
    art.advance(0);
    renderer.clear();
    renderer.save();
    art.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
    if (!canvas.parentElement) root.prepend(canvas);
    lastState = state;
    lastFrame = frame;
  };
}
