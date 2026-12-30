// Presentation may hold the handoff, but never owns a round or a reward.
const FADE_IN = 220, FADE_OUT = 380, LONGEST_HOLD = 15000;
let current = null;
let curtain = null;
let revision = 0;
let covered = Promise.resolve();
let holdTimer = 0;
export const cupSceneActive = () => current !== null;
export const cancelCupScene = () => { current?.abort(); void lowerCurtain(); };

const wait = ms => new Promise(done => setTimeout(done, ms));

// A failed load must never leave the player behind it.
function limitHold() {
  clearTimeout(holdTimer);
  holdTimer = setTimeout(lowerCurtain, LONGEST_HOLD);
}

// The curtain survives disposal of the scene renderer. Keep only a single
// raster, never its GL context, controls or captions. The arena owner decides
// when to reveal the next frame, even on a slow load.
function exitLight(cue, context) {
  if (cue === "lockdown" || cue === "codeBrown" || cue === "arrest") return "195,8,22,.32";
  if (cue === "refrigeration" || (cue === "travel" && context.levelId === "rooftop")) return "112,178,228,.18";
  return context.chapter === 2 ? "64,102,183,.2" : "223,133,53,.16";
}

function carryPicture(canvas, reduced, color) {
  if (!curtain || !canvas.width || !canvas.height) return;
  const picture = document.createElement("canvas");
  const scale = Math.min(1, 1920 / canvas.width, 1080 / canvas.height);
  picture.width = Math.round(canvas.width * scale);
  picture.height = Math.round(canvas.height * scale);
  const brush = picture.getContext("2d", { alpha: false });
  if (!brush) return;
  brush.drawImage(canvas, 0, 0, picture.width, picture.height);
  const inset = window.innerHeight > 0 ? Math.max(0, (1 - canvas.clientHeight / window.innerHeight) * 50) : 0;
  picture.style.cssText = `position:absolute;inset:0;margin:auto;width:100%;height:${100-2*inset}%;pointer-events:none`;
  picture.dataset.closingShot = "";
  picture.dataset.exitLight = color;
  if (reduced) picture.dataset.reducedMotion = "";
  // A long scene already elapsed behind the dialog. Restart the slow-load
  // hint here so it never stamps the closing shot on a normal reveal.
  const note = curtain.querySelector("span");
  note.style.transition = "none";
  note.style.opacity = "0";
  curtain.prepend(picture);
  void note.offsetWidth;
  note.style.transition = "opacity .4s 2s";
  note.style.opacity = ".75";
  if (!reduced && inset > 0) {
    for (const side of ["top", "bottom"]) {
      const bar = document.createElement("div");
      bar.dataset.scope = side;
      bar.style.cssText = `position:absolute;left:0;right:0;${side}:0;height:${inset}%;background:#08090c;pointer-events:none`;
      curtain.append(bar);
    }
  }
}

function clearPicture(sheet) {
  sheet.querySelectorAll("[data-closing-shot],[data-scope]").forEach(node => node.remove());
  sheet.style.background = "var(--paper,#090914)";
}

// One dark sheet sits between the game, the menu and every scene, so loading
// screens and half-built rooms never show through a cut.
export async function raiseCurtain() {
  revision++;
  limitHold();
  if (curtain) {
    clearPicture(curtain);
    curtain.style.pointerEvents = "";
    if (curtain.style.opacity !== "1") {
      curtain.style.transition = `opacity ${FADE_IN}ms ease-in`;
      curtain.style.opacity = "1";
      covered = wait(FADE_IN);
    }
    return covered;
  }
  curtain = document.createElement("div");
  curtain.id = "cr-cup-curtain";
  curtain.setAttribute("aria-hidden", "true");
  curtain.setAttribute("popover", "manual");
  curtain.style.cssText = `position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;z-index:2147483000;background:var(--paper,#090914);opacity:0;transition:opacity ${FADE_IN}ms ease-in`;
  // Stay quiet through a normal cut. Explain a slow one.
  const note = document.createElement("span");
  note.textContent = "Loading…";
  note.style.cssText = "position:absolute;inset:auto 0 12%;text-align:center;color:var(--ink,#fff9e3);font:400 18px var(--head,system-ui);opacity:0;transition:opacity .4s 2s";
  curtain.append(note);
  document.body.append(curtain);
  // The top layer keeps it above an open dialog. The scene opens above it.
  curtain.showPopover?.();
  void curtain.offsetWidth;
  note.style.opacity = ".75";
  curtain.style.opacity = "1";
  covered = wait(FADE_IN);
  return covered;
}

export async function lowerCurtain() {
  const sheet = curtain;
  if (!sheet) return;
  const request = ++revision;
  clearTimeout(holdTimer);
  sheet.style.transition = `opacity ${FADE_OUT}ms ease-out`;
  sheet.style.pointerEvents = "none";
  // Give the picture underneath a frame before showing it.
  await wait(60);
  if (request !== revision) return;
  const picture = sheet.querySelector("[data-closing-shot]");
  if (picture) {
    if (picture.dataset.exitLight && !picture.hasAttribute("data-reduced-motion")) {
      const spill = document.createElement("div");
      spill.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:5;background:radial-gradient(ellipse,transparent 38%,rgba(${picture.dataset.exitLight}))`;
      document.body.append(spill);
      const fade = spill.animate?.([{opacity:1},{opacity:0}], { duration:4200, easing:"ease-out", fill:"forwards" });
      if (fade) fade.onfinish = fade.oncancel = () => spill.remove();
      else spill.remove();
    }
    sheet.style.background = "transparent";
    const note = sheet.querySelector("span");
    note.style.transition = "none";
    note.style.opacity = "0";
    picture.style.transition = `opacity ${FADE_OUT}ms ease-out`;
    picture.style.opacity = "0";
    for (const bar of sheet.querySelectorAll("[data-scope]")) {
      bar.style.transition = `transform ${FADE_OUT}ms ease-in-out`;
      bar.style.transform = bar.dataset.scope === "top" ? "translateY(-100%)" : "translateY(100%)";
    }
  } else sheet.style.opacity = "0";
  await wait(FADE_OUT);
  if (request !== revision) return;
  sheet.remove();
  curtain = null;
}

/**
 * @param {Parameters<typeof import("../ui/cupScene.js").playCupScene>[0]} cue
 * @param {{hold?:boolean,gameplay?:boolean,[key:string]:any}} [options] `hold` leaves the curtain up. Call lowerCurtain() once the next view is ready.
 */
export async function showCupScene(cue, { hold = false, gameplay = false, ...context } = {}) {
  if (current) return;
  const controller = new AbortController();
  current = controller;
  try {
    const [{ playCupScene }] = await Promise.all([import("../ui/cupScene.js"), raiseCurtain()]);
    clearTimeout(holdTimer);
    if (!controller.signal.aborted) await playCupScene(cue, {
      ...context, signal: controller.signal,
      ...(hold && gameplay ? { onHandoff: (canvas, reduced) => carryPicture(canvas, reduced, exitLight(cue, context)) } : {}),
    });
  } catch (error) {
    console.warn("[Shift Cups] Skipped a scene that could not play", error);
  } finally {
    current = null;
    if (hold) limitHold();
    else void lowerCurtain();
  }
}
