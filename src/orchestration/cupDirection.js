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

// One dark sheet sits between the game, the menu and every scene, so loading
// screens and half-built rooms never show through a cut.
export async function raiseCurtain() {
  revision++;
  limitHold();
  if (curtain) {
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
  sheet.style.opacity = "0";
  await wait(FADE_OUT);
  if (request !== revision) return;
  sheet.remove();
  curtain = null;
}

/**
 * @param {Parameters<typeof import("../ui/cupScene.js").playCupScene>[0]} cue
 * @param {{hold?:boolean,[key:string]:any}} [options] `hold` leaves the curtain up. Call lowerCurtain() once the next view is ready.
 */
export async function showCupScene(cue, { hold = false, ...context } = {}) {
  if (current) return;
  const controller = new AbortController();
  current = controller;
  try {
    const [{ playCupScene }] = await Promise.all([import("../ui/cupScene.js"), raiseCurtain()]);
    clearTimeout(holdTimer);
    if (!controller.signal.aborted) await playCupScene(cue, { ...context, signal: controller.signal });
  } catch (error) {
    console.warn("[Shift Cups] Skipped a scene that could not play", error);
  } finally {
    current = null;
    if (hold) limitHold();
    else void lowerCurtain();
  }
}
