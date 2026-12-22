import { stopStamp } from "./hudStamp.js";
import { gsap } from "gsap";
import { createNeonConfetti } from "./neonConfetti.js";
import "./styles/tokens.css";
import "./styles/results.css";

import {
  animateButtonPress,
  animateButtonRelease,
  animateMenuDismiss,
  cancelAnimationsIn,
} from "../animations.js";

let podium = null;

/** @type {WeakSet<Element>} */
const resultsPressWired = new WeakSet();

/**
 * @param {HTMLElement} btn
 */
function wireResultsButtonFeedback(btn) {
  if (!btn || resultsPressWired.has(btn)) return;
  resultsPressWired.add(btn);

  let pressed = false;

  const onPress = (e) => {
    if (btn.disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pressed = true;
    animateButtonPress(btn, { duration: 70, scale: 0.96 });
  };

  const onRelease = () => {
    if (!pressed) return;
    pressed = false;
    animateButtonRelease(btn, { duration: 130 });
  };

  btn.addEventListener("pointerdown", onPress);
  btn.addEventListener("pointerup", onRelease);
  btn.addEventListener("pointercancel", onRelease);
  btn.addEventListener("pointerleave", (e) => {
    if (pressed && e.pointerType === "mouse") onRelease();
  });
}

/**
 * Active winner confetti.
 * @type {Map<string, { rafId: number, canvas: HTMLCanvasElement }>}
 */
const activeCanvasFields = new Map();

/**
 * Mount the DPR-capped canvas as the
 * overlay's first child (panel paints above), and a self-terminating rAF loop
 * with a tail fade window. Only the particles differ — `makeDrawFrame(w, h)`
 * builds them and returns the per-frame draw callback.
 *
 * @param {HTMLElement} overlay Results overlay root (position: fixed container).
 * @param {{
 *   className: string,
 *   durationMs: number,
 *   tailFadeMs: number,
 *   makeDrawFrame: (w: number, h: number) =>
 *     (ctx: CanvasRenderingContext2D, frame: { elapsed: number, fade: number }) => void,
 * }} opts
 */
function spawnOverlayCanvasField(overlay, opts) {
  const { className, durationMs, tailFadeMs, makeDrawFrame } = opts;

  // * One field of this kind at a time — cancel and remove any still in flight.
  const prev = activeCanvasFields.get(className);
  if (prev) {
    cancelAnimationFrame(prev.rafId);
    prev.canvas.remove();
    activeCanvasFields.delete(className);
  }

  const canvas = document.createElement("canvas");
  canvas.className = className;
  canvas.setAttribute("aria-hidden", "true");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // The fixed results overlay fills the viewport. Reading its dimensions
  // just after display changes would lay out the receipt twice.
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
  // * First child — the panel is a later sibling, so UI always paints above the field.
  overlay.insertBefore(canvas, overlay.firstChild);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const drawFrame = makeDrawFrame(w, h);
  const state = { rafId: 0, canvas };
  activeCanvasFields.set(className, state);

  const startTs = performance.now();
  const tick = (ts) => {
    const elapsed = ts - startTs;
    if (elapsed >= durationMs || !canvas.isConnected) {
      canvas.remove();
      if (activeCanvasFields.get(className) === state) activeCanvasFields.delete(className);
      return;
    }
    const fade = elapsed > durationMs - tailFadeMs ? (durationMs - elapsed) / tailFadeMs : 1;
    ctx.clearRect(0, 0, w, h);
    drawFrame(ctx, { elapsed, fade });
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

/**
 * Fires a winner-colored confetti burst over the results overlay. Self-contained
 * canvas animation (~4.0s) that cleans itself up; respects reduced motion.
 *
 * Visual: tumbling paper chips + soft additive neon glows (Shadertoy-style gaussian
 * blobs — original canvas impl, game palette). Overlay stays transparent so the
 * podium UI/game still read underneath.
 *
 * @param {HTMLElement} overlay Results overlay root (position: fixed container).
 * @param {string[]} colors CSS colors — index 0 is the winner's neon (weighted heavier).
 */
export function spawnResultsConfetti(overlay, colors) {
  if (!overlay || !Array.isArray(colors) || colors.length === 0) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  if (reduced) return;

  spawnOverlayCanvasField(overlay, {
    className: "results-confetti",
    durationMs: 4000,
    tailFadeMs: 700,
    makeDrawFrame: (w, h) => createNeonConfetti(w, h, colors),
  });
}

const SCRAMBLE_GLYPHS = "0123456789#$%*+-/=";

/** @type {(() => void) | null} */
let _cancelActiveScramble = null;

/**
 * RESULTS-RECEIPT-1: Pure deterministic Text Scramble frame generator.
 * Locks characters left-to-right as progress moves 0 -> 1; preserves spaces
 * and separators so the verdict line never jitters width.
 *
 * @param {string} target
 * @param {number} progress 0..1
 * @param {number} [seed=0]
 * @returns {string}
 */
export function scrambleFrameText(target, progress, seed = 0) {
  const text = String(target ?? "");
  if (!text || progress >= 1) return text;
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const locked = Math.floor(p * text.length);
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (i < locked || ch === " " || ch === "·" || ch === "—" || ch === "-") {
      out += ch;
    } else {
      const idx = (i * 7 + seed * 13) % SCRAMBLE_GLYPHS.length;
      out += SCRAMBLE_GLYPHS[idx];
    }
  }
  return out;
}

/**
 * @param {HTMLElement} el
 * @param {string} finalText
 * @param {number} [durationMs=240]
 */
function runVerdictScramble(el, finalText, durationMs = 240) {
  if (_cancelActiveScramble) {
    _cancelActiveScramble();
    _cancelActiveScramble = null;
  }
  if (!el || !finalText) return;
  const startMs = performance.now();
  let rafId = 0;
  let step = 0;
  let done = false;

  const finish = () => {
    if (done) return;
    done = true;
    if (rafId) cancelAnimationFrame(rafId);
    el.textContent = finalText;
    if (_cancelActiveScramble === finish) _cancelActiveScramble = null;
  };
  _cancelActiveScramble = finish;

  const tick = () => {
    if (done) return;
    const elapsed = performance.now() - startMs;
    const progress = elapsed / durationMs;
    if (progress >= 1) {
      finish();
      return;
    }
    step += 1;
    el.textContent = scrambleFrameText(finalText, progress, step);
    rafId = requestAnimationFrame(tick);
  };
  el.textContent = scrambleFrameText(finalText, 0, 1);
  rafId = requestAnimationFrame(tick);
}

/**
 * @param {Element | null | undefined} root
 */
export function cancelResultsAnimations(root) {
  podium?.progress(1).kill();
  podium = null;
  if (_cancelActiveScramble) {
    _cancelActiveScramble();
    _cancelActiveScramble = null;
  }
  if (root instanceof Element) cancelAnimationsIn(root);
}

/**
 * Quick anticipation exit for the results overlay — a short (~120ms) panel drop,
 * then `display:none`. No long outro: players want back into the match. Interaction
 * is cut synchronously so nothing lands during the beat.
 *
 * @param {HTMLElement | null | undefined} overlay Overlay container (display-toggled).
 * @param {HTMLElement | null | undefined} panel Podium panel to animate out.
 * @param {{ onComplete?: () => void }} [opts]
 * @returns {Promise<void>}
 */
export function animateResultsDismiss(overlay, panel, opts = {}) {
  if (!(overlay instanceof HTMLElement)) {
    opts.onComplete?.();
    return Promise.resolve();
  }
  for (const mark of overlay.querySelectorAll(".hud-stamp")) stopStamp(mark.parentElement);
  overlay.style.pointerEvents = "none";
  return animateMenuDismiss(panel instanceof HTMLElement ? panel : overlay, {
    container: overlay,
    duration: 120,
    onComplete: opts.onComplete,
  });
}

/**
 * Plays podium entrance: overlay fade, panel slide, staggered scores with count-up.
 * @param {{
 *   overlay: HTMLElement,
 *   panel: HTMLElement,
 *   title: HTMLElement,
 *   verdict?: HTMLElement | null,
 *   scoreRows: Array<{ row: HTMLElement, valEl: HTMLElement, score: number, isWinner: boolean, badge?: HTMLElement | null, format?: (n: number) => string }>,
 *   receiptTotal?: { element: HTMLElement, score: number } | null,
 *   receiptLines?: HTMLElement[] | null,
 *   playAgain?: HTMLElement | null,
 *   mainMenuBtn?: HTMLElement | null,
 * }} payload
 */
export function animateResultsPodiumShow(payload) {
  const {
    overlay,
    panel,
    title,
    verdict,
    scoreRows,
    receiptLines, receiptTotal,
    playAgain,
    mainMenuBtn,
  } = payload;

  cancelResultsAnimations(overlay);
  // * Default score formatting stays "N pts"; the podium passes its own
  // * "1st · N PTS" formatter per column.
  const fmt = (sr, n) => (sr.format ? sr.format(n) : `${Math.round(n)} pts`);

  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  if (reduced) {
    scoreRows.forEach((sr) => {
      sr.valEl.textContent = fmt(sr, sr.score);
    });
    if (receiptLines) {
      receiptLines.forEach((line) => {
        line.style.opacity = "1";
        line.style.clipPath = "";
      });
    }
    return;
  }

  const tl = podium = gsap.timeline({ defaults: { ease: "power2.out" } });
  tl.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: .26 }, 0)
    .fromTo(panel, { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: .34 }, .1)
    .fromTo(title, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .32, ease: "back.out(1.3)" }, .16);
  if (verdict) {
    const text = verdict.textContent || "";
    tl.fromTo(verdict, { opacity: 0 }, { opacity: 1, duration: .26 }, .2);
    if (text.trim()) runVerdictScramble(verdict, text, 240);
  }

  scoreRows.forEach((sr, i) => {
    const start = .22 + i * .055;
    if (sr.row) tl.fromTo(sr.row, { opacity: 0, x: -22 }, { opacity: 1, x: 0, duration: .32 }, start);
    if (sr.isWinner && sr.badge) {
      tl.fromTo(sr.badge, { opacity: 0, rotation: -12, scale: .6 },
        { opacity: 1, rotation: 0, scale: 1, duration: .36, ease: "back.out(2)" }, start + .19);
    }
    const counter = { value: 0 };
    sr.valEl.textContent = fmt(sr, 0);
    tl.to(counter, { value: sr.score, duration: .52, ease: "expo.out",
      onUpdate() { sr.valEl.textContent = fmt(sr, Math.round(counter.value)); },
    }, .22 + i * .09);
  });

  // Print the receipt without delaying either action.
  if (receiptLines?.length) {
    tl.fromTo(receiptLines, { opacity: 0, clipPath: "inset(0 100% 0 0)" },
      { opacity: 1, clipPath: "inset(0 0% 0 0)", duration: .18, stagger: .035 }, .24);
  }
  if (receiptTotal) {
    const { element, score } = receiptTotal;
    const counter = { value: 0 };
    const finalText = element.textContent;
    element.textContent = "0 PTS";
    tl.to(counter, { value: score, duration: .46, ease: "power2.out",
      onUpdate() { element.textContent = Math.round(counter.value) + " PTS"; },
      onComplete() { element.textContent = finalText; },
    }, .24 + (receiptLines?.length ?? 0) * .035);
  }
  receiptLines?.forEach((line, index) => {
    if (line.classList.contains("is-complete")) {
      tl.fromTo(line, { scale: .92 }, { scale: 1, ease: "back.out(2)", duration: .3 }, .35 + index * .035);
    }
  });
  const actions = [playAgain, mainMenuBtn].filter(Boolean);
  if (actions.length) tl.fromTo(actions, { opacity: 0, y: 10 },
    { opacity: 1, y: 0, duration: .3, stagger: .04, clearProps: "transform" }, .26 + scoreRows.length * .09);
}

/**
 * Creates and mounts the round results overlay (styles + DOM).
 *
 * @param {{ onMainMenuClick?: () => void }} [hooks] Optional hooks for button actions.
 * @returns {{
 *   overlay: HTMLDivElement,
 *   panel: HTMLDivElement,
 *   kicker: HTMLDivElement,
 *   title: HTMLHeadingElement,
 *   verdict: HTMLParagraphElement,
 *   finalScores: HTMLDivElement,
 *   receipt: HTMLDivElement,
 *   playAgain: HTMLButtonElement,
 *   mainMenuBtn: HTMLButtonElement,
 * }}
 */
export function initResultsOverlay(hooks = {}) {
  const { onMainMenuClick = () => {} } = hooks;

  const existing = document.getElementById("results-overlay");
  if (existing) existing.remove();
  const existingStyle = document.getElementById("results-overlay-style");
  if (existingStyle) existingStyle.remove();


  const overlay = document.createElement("div");
  overlay.id = "results-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Round results");

  // * 7g full-screen: the panel is the whole surface now, so it carries no
  // * billboard sticker material — the layout grid lives in results.css.
  const panel = document.createElement("div");
  panel.className = "results-panel";

  // * PA callout header (7g): store-voice kicker over the announcer headline; the
  // * per-round verdict ("NAME wins — 12 pts") drops to its own line beneath, since
  // * the podium below now carries who won.
  const kicker = document.createElement("div");
  kicker.className = "results-kicker";
  kicker.textContent = "◆ ATTENTION SHOPPERS";

  const title = document.createElement("h2");
  title.className = "results-title";
  title.textContent = "THE STORE IS NOW CLOSED";

  const verdict = document.createElement("p");
  verdict.className = "results-verdict";

  const finalScores = document.createElement("div");
  finalScores.className = "results-final";

  // * Match receipt — printed ledger of THIS round, filled by main.js from
  // * snapshotMatchStats(). Lines print on the podium count-up schedule.
  const receipt = document.createElement("div");
  receipt.className = "results-receipt";

  const actions = document.createElement("div");
  actions.className = "results-actions";

  const playAgain = document.createElement("button");
  playAgain.type = "button";
  playAgain.className = "results-btn cc-btn cc-btn--primary";
  playAgain.textContent = "PLAY AGAIN";
  playAgain.setAttribute("data-gamepad-focusable", "true");
  playAgain.disabled = false;

  const mainMenuBtn = document.createElement("button");
  mainMenuBtn.type = "button";
  mainMenuBtn.className = "results-btn results-btn--ghost cc-btn cc-btn--ghost";
  mainMenuBtn.textContent = "MAIN MENU";
  mainMenuBtn.setAttribute("data-gamepad-focusable", "true");
  mainMenuBtn.addEventListener("click", () => {
    onMainMenuClick();
  });

  actions.appendChild(playAgain);
  actions.appendChild(mainMenuBtn);

  panel.appendChild(kicker);
  panel.appendChild(title);
  panel.appendChild(verdict);

  // Podium + receipt + the PLAY AGAIN / MAIN MENU decision, and nothing else.
  // (The recessed ledger — lifetime stats, superlatives, per-challenge progress,
  // session history — was cut at review: clutter under the reward moment. What
  // survived is the receipt's CHALLENGE line, which reports objectives finished
  // during THIS round.)
  const resultsBody = document.createElement("div");
  resultsBody.className = "results-body";
  resultsBody.appendChild(finalScores);
  resultsBody.appendChild(receipt);
  resultsBody.appendChild(actions);

  panel.appendChild(resultsBody);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  wireResultsButtonFeedback(playAgain);
  wireResultsButtonFeedback(mainMenuBtn);

  return { overlay, panel, kicker, title, verdict, finalScores, receipt, playAgain, mainMenuBtn };
}
