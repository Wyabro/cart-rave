import "./styles/tokens.css";
import "./styles/results.css";

import {
  animateButtonPress,
  animateButtonRelease,
  animateMenuCardEnter,
  animateMenuDismiss,
  animateMenuReveal,
  cancelAnimationsIn,
  countUpNumber,
  createTimeline,
  fadeIn,
  stagger,
} from "../animations.js";

/** @type {number} */
let resultsEntranceToken = 0;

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
 *     (ctx: CanvasRenderingContext2D, frame: { dt: number, elapsed: number, fade: number, w: number, h: number }) => void,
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
  const w = overlay.clientWidth || window.innerWidth;
  const h = overlay.clientHeight || window.innerHeight;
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

  let lastTs = performance.now();
  const startTs = lastTs;
  const tick = (ts) => {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    const elapsed = ts - startTs;
    if (elapsed >= durationMs || !canvas.isConnected) {
      canvas.remove();
      if (activeCanvasFields.get(className) === state) activeCanvasFields.delete(className);
      return;
    }
    const fade = elapsed > durationMs - tailFadeMs ? (durationMs - elapsed) / tailFadeMs : 1;
    ctx.clearRect(0, 0, w, h);
    drawFrame(ctx, { dt, elapsed, fade, w, h });
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

/**
 * Parse CSS color (#rgb / #rrggbb / rgb()) to [r,g,b] 0–255. Fallback: hot pink.
 * @param {string} css
 * @returns {[number, number, number]}
 */
function parseCssRgb(css) {
  if (typeof css !== "string") return [255, 43, 214];
  const hex = css.trim();
  const m3 = /^#([0-9a-f]{3})$/i.exec(hex);
  if (m3) {
    const h = m3[1];
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  const m6 = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m6) {
    const h = m6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const mRgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(hex);
  if (mRgb) {
    return [
      Math.round(Number(mRgb[1])),
      Math.round(Number(mRgb[2])),
      Math.round(Number(mRgb[3])),
    ];
  }
  return [255, 43, 214];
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
    makeDrawFrame: (w, h) => {
      // * Club confetti palette (gold / cyan / pink / green) — winner color is mixed in.
      const NEON_PAL = ["#fadb2e", "#33c7f5", "#f2578a", "#7aeb66"];
      const palette = [colors[0], ...NEON_PAL, ...colors.slice(1)].filter(Boolean);

      const COUNT = Math.round(Math.min(170, Math.max(100, w / 8)));
      /** @type {{ x: number, y: number, vx: number, vy: number, rot: number, vrot: number, w: number, h: number, flutter: number, phase: number, rgb: [number, number, number], glowR: number }[]} */
      const pieces = [];
      for (let i = 0; i < COUNT; i += 1) {
        // * Weight the winner's color ~40% of pieces, neon accents for the rest.
        const colorCss = Math.random() < 0.4
          ? colors[0]
          : palette[Math.floor(Math.random() * palette.length)];
        const rgb = parseCssRgb(colorCss);
        pieces.push({
          x: Math.random() * w,
          y: -20 - Math.random() * h * 0.35,
          vx: (Math.random() - 0.5) * 120,
          vy: 80 + Math.random() * 170,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          w: 5 + Math.random() * 6,
          h: 8 + Math.random() * 8,
          flutter: 1.5 + Math.random() * 2.5,
          phase: Math.random() * Math.PI * 2,
          rgb,
          // * Soft bloom radius (px) — larger = more Shadertoy-like glow blobs.
          glowR: 10 + Math.random() * 16,
        });
      }

      return (ctx, { dt, elapsed, fade }) => {
        // * Additive pass — soft neon glows stack like exp(-dsq) blobs in fragment shaders.
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade;

        for (const p of pieces) {
          p.vy += 240 * dt;
          p.x += (p.vx + Math.sin(p.phase + elapsed * 0.004) * p.flutter * 22) * dt;
          p.y += p.vy * dt;
          p.rot += p.vrot * dt;
          if (p.y > h + 40 || p.y < -80) continue;

          const [r, g, b] = p.rgb;
          // * Pulse glow slightly so the field feels alive.
          const pulse = 0.75 + 0.25 * Math.sin(p.phase + elapsed * 0.008);
          const gr = p.glowR * pulse;

          // * Soft core: canvas radial gradient ≈ exp falloff (hot center → transparent).
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, gr);
          grad.addColorStop(0, `rgba(${r},${g},${b},${0.95 * pulse})`);
          grad.addColorStop(0.25, `rgba(${r},${g},${b},${0.45 * pulse})`);
          grad.addColorStop(0.6, `rgba(${r},${g},${b},${0.12 * pulse})`);
          grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, gr, 0, Math.PI * 2);
          ctx.fill();

          // * Hard confetti chip on top of the glow (readable “paper” silhouette).
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const fold = 0.45 + Math.abs(Math.sin(p.phase + elapsed * 0.006)) * 0.55;
          ctx.scale(1, fold);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          // * Specular glint on the fold.
          ctx.fillStyle = `rgba(255,255,255,${0.35 * fold})`;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w * 0.35, p.h);
          ctx.restore();
        }

        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      };
    },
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
    receiptLines,
    playAgain,
    mainMenuBtn,
  } = payload;

  const token = ++resultsEntranceToken;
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

  overlay.style.opacity = "0";
  panel.style.opacity = "0";
  title.style.opacity = "0";
  if (verdict) verdict.style.opacity = "0";
  scoreRows.forEach((sr) => {
    sr.row.style.opacity = "0";
    sr.valEl.textContent = fmt(sr, 0);
    if (sr.badge) sr.badge.style.opacity = "0";
  });
  if (receiptLines) receiptLines.forEach((line) => { line.style.opacity = "0"; });
  if (playAgain) playAgain.style.opacity = "0";
  if (mainMenuBtn) mainMenuBtn.style.opacity = "0";

  const tl = createTimeline();

  tl.add(overlay, {
    opacity: [0, 1],
    duration: 260,
    ease: "outQuad",
  })
  .add(panel, {
    opacity: [0, 1],
    translateY: [22, 0],
    duration: 340,
    ease: "outExpo",
  }, 100)
  .add(title, {
    opacity: [0, 1],
    translateY: [12, 0],
    duration: 320,
    ease: "outBack(1.3)",
  }, 160);

  if (verdict) {
    const finalVerdict = verdict.textContent || "";
    tl.add(verdict, {
      opacity: [0, 1],
      translateY: [8, 0],
      duration: 260,
      ease: "outQuad",
    }, 200);
    if (finalVerdict.trim()) {
      runVerdictScramble(verdict, finalVerdict, 240);
    }
  }

  const rowEls = scoreRows.map((sr) => sr.row).filter(Boolean);
  if (rowEls.length > 0) {
    tl.add(rowEls, {
      opacity: [0, 1],
      translateY: [16, 0],
      scale: [0.94, 1],
      duration: 360,
      ease: "outBack(1.3)",
      delay: stagger(55),
    }, 220);
  }

  scoreRows.forEach((sr, i) => {
    const { valEl, score, isWinner, badge } = sr;
    if (isWinner && badge) {
      tl.add(badge, {
        opacity: [0, 1],
        translateY: [10, 0],
        scale: [0.65, 1],
        duration: 320,
        ease: "outBack(1.8)",
      }, 220 + i * 55 + 70);
    }

    countUpNumber(valEl, score, 520, {
      delay: 220 + i * 90,
      ease: "outExpo",
      formatter: (n) => fmt(sr, n),
    });
  });

  // * RESULTS-RECEIPT-1: Thermal-receipt Typewriter wipe (35ms stagger per line)
  // * so the till slip prints briskly without blocking Play Again.
  if (receiptLines) {
    receiptLines.forEach((line, i) => {
      tl.add(line, {
        opacity: [0, 1],
        clipPath: ["inset(0 100% 0 0)", "inset(0 0% 0 0)"],
        duration: 180,
        ease: "outQuad",
      }, 240 + i * 35);
    });
  }

  // Reward beat: after the rows settle, give the winner row a quick celebratory
  // pop so the champion is unmistakably the peak of the panel.
  const winnerRow = scoreRows.find((sr) => sr.isWinner)?.row;
  if (winnerRow) {
    tl.add(winnerRow, {
      scale: [1, 1.05, 1],
      duration: 460,
      ease: "outElastic(1, 0.6)",
    }, 220 + scoreRows.length * 55 + 120);
  }

  const endBase = 220 + scoreRows.length * 90;

  // Actions lead the lower half — the reward decision, not buried under the ledger.
  if (playAgain) {
    tl.add(playAgain, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 300,
      ease: "outBack(1.2)",
    }, endBase + 40);
  }

  if (mainMenuBtn) {
    tl.add(mainMenuBtn, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 300,
      ease: "outBack(1.2)",
    }, endBase + 80);
  }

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
