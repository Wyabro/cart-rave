/**
 * Cart Clash loading screens — initial boot splash + mode-entry overlay.
 */

import "./styles/tokens.css";
import "./loadingScreen.css";
import { resolveLevelId, LEVEL_STORAGE_KEY } from "../levels/index.js";
import { storageGet, storageSet, STORAGE_KEYS } from "../utils/storage.js";
import { markBootPhase, onBootPhase, readBootTimeline } from "../utils/bootTimeline.js";
import { noteModeEntryHidden, noteModeEntryShown } from "../utils/autoQuality.js";

const MODE_OVERLAY_ID = "cr-mode-load";
const FADE_MS = 420;
/** Minimum time the mode-entry overlay stays up so cold paths remain visible. */
const MIN_MODE_ENTRY_VISIBLE_MS = 720;
/** Warm same-level path: skip most of the artificial floor (brand flash only). */
const MIN_MODE_ENTRY_WARM_MS = 200;

/**
 * LOAD-TIPS-1: mode-entry subtitle teaches rules, not flavor gags.
 * Mechanical truth must match HOW TO PLAY (`index.html` #cr-howto-screen) —
 * AISLE tags below; do not invent SD win conditions here (no SD aisle).
 * Shared across arenas: rules are not arena-specific. Warm loads often never
 * rotate (floor 200ms); value is one random tip per show + swap on long cold.
 * loadshots.mjs mirrors this list on purpose — keep them in lockstep.
 * @type {readonly string[]}
 */
export const LOAD_TIPS = Object.freeze([
  "Hop while turning to dodge. Charge boost through the slide and release at the chime.", // AISLE 2
  "Hop to clear a pit or land on someone.", // AISLE 1
  "You only score when you force a rival off the edge.", // AISLE 3
  "Chain KOs before the streak fades — RAMPAGE · SAVAGE · CARNAGE.", // AISLE 5
  "Every ~18s the PA calls a directive that rewrites the round.", // AISLE 7
  "Scoring fills your cargo bay — fuller means heavier and a bigger spill.", // AISLE 6
]);

/**
 * Kickers are the store voice the rest of the redesign speaks in ("WEEKLY
 * RESTOCK", "STORE POLICY · ALL SALES FINAL", "THE STORE IS NOW CLOSED") — a
 * loading screen is the store getting an aisle ready for you.
 * Subtitle rotation uses {@link LOAD_TIPS}, not per-theme flavor.
 */
const THEME_COPY = {
  classic: {
    title: "CART RAVE",
    // * LOAD-POSTER-1: the poster lockup breaks at an authored point, never by
    // * wrapping — the break must not move between viewports. `title` stays the
    // * flat string because loadshots asserts textContent equality against it.
    titleLines: ["CART", "RAVE"],
    meta: "AISLE 01",
    kicker: "RESTOCKING THE DANCE FLOOR",
  },
  backrooms: {
    title: "THE STOREROOMS",
    titleLines: ["THE", "STOREROOMS"],
    meta: "AISLE 02",
    kicker: "AISLE INVENTORY IN PROGRESS",
  },
  zanzibar: {
    title: "SUNDIAL STATION",
    titleLines: ["SUNDIAL", "STATION"],
    meta: "AISLE 03",
    kicker: "OPENING THE SUNDECK",
  },
  slickrockDivide: {
    title: "RED ROCK RIM",
    titleLines: ["RED ROCK", "RIM"],
    meta: "AISLE 05",
    kicker: "CLEARING THE CANYON",
  },
  rooftop: {
    title: "NIGHT SHIFT",
    titleLines: ["NIGHT", "SHIFT"],
    meta: "AISLE 04",
    kicker: "OPENING THE ROOF AFTER HOURS",
  },
};
const ARENA_THEME_CLASSES = Object.keys(THEME_COPY).map((theme) => `cr-load--${theme}`);

let modeOverlayEl = null;
let modeTitleEl = null;
let modeKickerEl = null;
let modeMetaEl = null;
let modeSubtitleEl = null;
let modeVisualSlot = null;
let modeEntryVisible = false;
/** Resolvers waiting for the mode-entry overlay to finish dismissing. */
let modeEntryHiddenWaiters = [];
let bootDismissed = false;
// * Increments on every show — a dismiss's delayed finish() compares generations so a
// * re-show during the ~600ms fade window can't be clobbered by the stale dismissal
// * (which would also prematurely flush the NEW session's modeEntryHiddenWaiters,
// * releasing the solo-countdown gate while loading is still in flight).
let modeEntryShowGen = 0;
/** Nested mode-entry tasks share one overlay (level switch + play bootstrap). */
let modeEntryDepth = 0;
/** @type {number} */
let modeEntryShownAt = 0;
/** @type {number | null} */
let modeMsgIntervalId = null;

/* ── Mode-entry progress: monotonic floor + ambient ticker (LOAD-PROGRESS-1) ── */

/**
 * Current meter value, fractional. The floor: {@link setProgress} ignores anything
 * below it, exactly like the boot splash's `window.__crBootFloor`
 * (`index.html:597-608`, BOOT-METER-1) — *"Floor only goes up."*
 *
 * Without it `bootstrap.js:463`'s 88 paints over `levels/index.js:154`'s 90 on the
 * world-warm-but-arena-stale path and the bar visibly steps backwards.
 * @type {number}
 */
let modeProgressValue = 0;
/** @type {number | null} */
let modeTickerId = null;
/** Unsubscribe for the live boot-phase listener; null when not subscribed. */
let modeBootPhaseOff = /** @type {(() => void) | null} */ (null);

/**
 * Every value the mode-entry meter is known to land on — the real reports
 * (`bootstrap.js` 5/15/88/94/100, `main.js:1719` 96) plus {@link BOOT_PHASE_ANCHORS}.
 * The ticker creeps toward the next entry above the current value and stops one point
 * short, so ambient motion can never claim a milestone that has not happened.
 */
const MODE_PROGRESS_ANCHORS = [0, 5, 15, 20, 55, 78, 85, 88, 94, 96, 100];

/**
 * Boot phases that bracket the cold-arena silence, mapped to meter values.
 *
 * `bootstrap.js` reports 15 and then nothing until 88 — everything between is one
 * un-awaited `ensureWorldBootstrapped` flight (Rapier WASM, PMREM bake, level chunk,
 * the synchronous `initArena`, shader warm). These four marks already fire at the seams
 * inside that window, so the meter can track real work without any new instrumentation
 * and without threading a reporter through the bootstrap promise.
 *
 * `idle-shader-*` dominates the window and varies 1.7–4.2s by machine (main.js:2878).
 * @type {Record<string, number>}
 */
const BOOT_PHASE_ANCHORS = {
  "world-init-start": 20,
  "idle-shader-start": 55,
  "idle-shader-end": 78,
  "world-ready": 85,
};

/** Ambient ticker cadence, matching the boot splash's 200ms (`index.html:588`). */
const MODE_TICK_MS = 200;
/** Ticks a full segment is paced to fill (~10s) before it saturates below its ceiling. */
const MODE_TICKS_PER_SEGMENT = 50;
/**
 * Floor on the per-tick step, so a nearly-filled segment still repaints a whole point
 * every ~400ms instead of decaying into stillness. Tuned, not guessed: at 0.2 the last
 * band (96 → the 100 cap) changed its ROUNDED text only once a second, which stacked
 * on top of the shader-warm block and put the tail over the loadshots gap gate.
 */
const MODE_MIN_TICK_STEP = 0.5;

/**
 * The next known anchor strictly above `value` — the ticker's ceiling.
 * @param {number} value
 * @returns {number}
 */
function nextProgressAnchor(value) {
  for (const anchor of MODE_PROGRESS_ANCHORS) {
    if (anchor > value) return anchor;
  }
  return 100;
}

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/* ── Mode-entry theme visual builders ─────────────────────────────────────────
   The level poster is an inline print. It has no asset fetch or GPU warmup.
   Keep the original loadshots markers isolated from the visible artwork. */
function buildArenaMotif(theme) {
  const wrap = document.createElement("div");
  wrap.className = "cr-load__visual cr-load__visual--" + theme;
  const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("");
  const navy = "#07151e";
  let print, signature = "";
  if (theme === "zanzibar") {
    signature = '<span class="sea-sun"></span><div class="sea-water"><span></span><span></span><span></span></div><span class="sea-deck"></span>';
    print = `
      <circle cx="408" cy="300" r="193" fill="#fff3ba"/>
      <path d="M0 421L147 360 255 399 354 385 447 416 621 342 800 373V800H0" fill="#be5343"/>
      <path d="M0 434H800V800H0" fill="#384559"/>
      <path fill="#ffb45b" d="${repeat(21,i => 'M'+(233+i*6+Math.sin(i*21)*47)+' '+(437+i*11)+'h'+(320-i*11)+'l-25 4h-'+(310-i*11)+'z')}"/>
      <g fill="${navy}">${[0,1,2].map(i=>`<g transform="translate(${218+208*i} ${350-i*21}) scale(${[.52,.86,.63][i]})">
        <path d="M-3 0L-8 265H7L3 0Z"/><circle r="9"/>
        ${repeat(3,n=>'<path transform="rotate('+(120*n+i*30-22)+')" d="M0 0L-10-47 0-179 5-36Z"/>')}
        </g>`).join("")}<path d="M0 629L211 564H658L800 619V800H0"/></g>
      <path d="M64 636L238 579H641L790 629M221 617H658" fill="none" stroke="#ffae55" stroke-width="5"/> `;
  } else if (theme === "rooftop") {
    print = `<circle cx="450" cy="251" r="134" fill="#fffde6"/>
      <path fill="#70bbd0" d="M68 170h212l-52 5H43ZM330 301h373l-53 8H265ZM302 282h220l-100 4H267Z"/>
      ${repeat(2,j=>repeat(16,i=>{
        const top = Math.round(260+122*j+Math.sin(14*i+j)*88);
        return `<g transform="translate(${i*54-12} ${top})"><path fill="${j?navy:"#12374a"}" d="M0 0h58v520H0zM14 0v-19h19V0M21-16v-41h2v41"/>
          <path fill="${j?"#ffdd79":"#69acc0"}" d="${repeat(10,k=>'M'+(8+k%2*19)+' '+(16+20*k)+'h'+(k%3===0?25:9)+'v5h-28z')}"/></g>`;
      }))}`;
  } else if (theme === "classic") {
    signature = '<span class="cr-load__vinyl"></span><span class="cr-load__laser"></span><span class="cr-load__laser"></span><span class="cr-load__laser"></span><div class="cr-load__crowd"><span></span><span></span><span></span><span></span><span></span></div>';
    print = `<g transform="translate(400 380) rotate(-26)">
      <circle r="287" fill="${navy}"/>
      ${repeat(19,i=>'<circle fill="none" stroke="#27506a" stroke-width="2" r="'+(132+i*8)+'"/>')}
      <path fill="#7594ac" opacity=".38" d="M0 0L-274-78A285 285 0 0 1-204-199ZM0 0L274 78A285 285 0 0 1 204 199Z"/>
      <circle r="112" fill="#ffdb68"/><circle r="15" fill="${navy}"/>
      <path stroke="${navy}" stroke-width="14" d="M-57-46H57M-35-71H35M-36 55H36"/>
      </g><path stroke="#fffdf5" stroke-width="16" fill="none" d="M703 58L660 364 569 499"/>
      <path d="M532 518l55-86 33 21-51 84z" fill="#ffdb68"/>`;
  } else if (theme === "backrooms") {
    signature = '<span class="furn-box"></span><span class="furn-box"></span><span class="furn-box"></span><span class="furn-chair"></span>';
    print = `<path d="M0 0H800L402 469Z" fill="#ffedab"/>
      <path stroke="#fffef3" stroke-width="16" d="M304 122H504M346 244H464M369 319H439"/>
      ${repeat(2,j=>`<g transform="translate(${j*800} 0) scale(${1-2*j} 1)">
        ${repeat(6,i=>`<g transform="translate(400 450) scale(${.68**(5-i)})">
          <path d="M-468-530L-280-312V140L-468 310Z" fill="#95552f" stroke="${navy}" stroke-width="15"/>
          <path fill="none" stroke="${navy}" stroke-width="26" d="M-459-302L-277-163M-460-53L-277-16M-290-319V153"/>
          <path stroke="#ffe394" stroke-width="14" d="M-414-163l28 14M-413 31h30"/>
          </g>`)}
        <path d="M0 800L400 450 81 800Z" fill="#ffecac"/></g>`)}`;
  } else if (theme === "slickrockDivide") {
    print = `<circle cx="490" cy="258" r="140" fill="#fff1a5"/>
      <path fill="#cb5530" d="M0 387L141 347 200 239 290 239 310 344 345 374 418 375 458 316 529 310 563 386 769 361 800 327V800H0"/>
      <path fill="#8a362a" d="M0 505L165 454 240 407 420 465 507 441 579 354 593 185 646 176 668 287 710 306 734 375 800 393V800H0"/>
      <path fill="${navy}" d="M0 490L185 545 294 528 400 576 646 478 800 490V800H0"/>
      <path fill="#ffcd7b" d="M385 452Q604 467 409 540T600 800H229Q155 656 370 540T385 452"/>`;
  } else {
    print = `<g transform="translate(400 400)" stroke="${navy}" stroke-width="26" fill="none">
      <circle r="145"/>${repeat(12,i=>'<path transform="rotate('+i*30+')" d="M0 203v76"/>')}</g>`;
  }
  wrap.innerHTML = `<svg class="cr-load__svg cr-load__motif" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${print}</svg><div class="cr-load__sig" aria-hidden="true">${signature}</div>`;
  return wrap;
}

function ensureModeOverlay() {
  if (modeOverlayEl) return modeOverlayEl;

  modeOverlayEl = document.createElement("div");
  modeOverlayEl.id = MODE_OVERLAY_ID;
  modeOverlayEl.className = "cr-load cr-load--hidden";
  modeOverlayEl.setAttribute("aria-live", "polite");
  modeOverlayEl.setAttribute("aria-busy", "false");
  // * Shell geometry, mirroring `.cr-screen`: header row (Goldman kicker + aisle
  // * meta over a hairline rule), centre stage carrying the arena scene WITH the
  // * poster title layered over it, full-bleed strip along the bottom.
  // *
  // * LOAD-POSTER-1: the title is a PERMANENT child of the stage, sibling to
  // * `.cr-load__scene`. Only the scene is swapped per arena — `applyTheme` and the
  // * quality overlay both `replaceChildren()` the slot, so a title parked directly
  // * under `.cr-load__stage` (as the slot used to be) would be deleted every show.
  modeOverlayEl.innerHTML =
    '<div class="cr-load__bg"></div>' +
    '<div class="cr-load__vignette"></div>' +
    '<div class="cr-load__shell">' +
    '<div class="cr-load__hd">' +
    '<div class="cr-load__hd-row">' +
    '<div class="cr-load__kicker"></div>' +
    '<div class="cr-load__meta"></div>' +
    "</div>" +
    '<div class="cr-load__rule"></div>' +
    "</div>" +
    '<div class="cr-load__stage">' +
    '<div class="cr-load__scene"></div>' +
    '<div class="cr-load__title"></div>' +
    "</div>" +
    '<div class="cr-load__strip">' +
    '<div class="cr-load__meter">' +
    '<div class="cr-load__meter-inner">' +
    '<span class="cr-load__meter-label">STOCKING</span>' +
    '<div class="cr-load__track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
    '<span class="cr-load__fill"></span>' +
    "</div>" +
    '<span class="cr-load__pct">0%</span>' +
    "</div>" +
    "</div>" +
    '<div class="cr-load__subtitle"></div>' +
    "</div>" +
    "</div>";

  modeTitleEl = modeOverlayEl.querySelector(".cr-load__title");
  modeKickerEl = modeOverlayEl.querySelector(".cr-load__kicker");
  modeMetaEl = modeOverlayEl.querySelector(".cr-load__meta");
  modeSubtitleEl = modeOverlayEl.querySelector(".cr-load__subtitle");
  // * The SCENE is the decor slot, not the stage — the stage also holds the
  // * permanent title, which a stage-level replaceChildren() would eat.
  modeVisualSlot = modeOverlayEl.querySelector(".cr-load__scene");

  document.body.appendChild(modeOverlayEl);
  return modeOverlayEl;
}

/**
 * Unconditional DOM write. Only {@link setProgress} may call it — everything else must
 * go through the floor.
 * @param {number} clamped 0–100, already clamped
 * @param {string} [label]
 */
function paintProgress(clamped, label) {
  const rounded = Math.round(clamped);
  const track = modeOverlayEl?.querySelector(".cr-load__track");
  const fill = modeOverlayEl?.querySelector(".cr-load__fill");
  const pctEl = modeOverlayEl?.querySelector(".cr-load__pct");
  if (track) track.setAttribute("aria-valuenow", rounded.toString());
  if (fill instanceof HTMLElement) fill.style.width = `${clamped}%`;
  if (pctEl) pctEl.textContent = `${rounded}%`;
  if (label && modeSubtitleEl) {
    modeSubtitleEl.textContent = label;
  }
}

/**
 * Raises the meter to `pct`, never lowers it (see {@link modeProgressValue}).
 * A below-floor call still gets its label — the status line is not the bar, and
 * swallowing it would mute `bootstrap.js:463`'s "Warming physics…" on the stale path.
 * @param {number} pct
 * @param {string} [label]
 */
function setProgress(pct, label) {
  const clamped = Math.max(0, Math.min(100, pct));
  if (clamped < modeProgressValue) {
    if (label && modeSubtitleEl) modeSubtitleEl.textContent = label;
    return;
  }
  modeProgressValue = clamped;
  paintProgress(clamped, label);
}

/**
 * Reports real loading progress to the mode-entry overlay.
 *
 * The milestones are `bootstrap.js`'s (5 preparing → 15 building → 88 physics →
 * 94 carts → `main.js:1719` 96 → 100), plus `levels/index.js`'s 20/60/90 on the paths
 * that forward a reporter. NOTE that `levels/index.js`'s 60 (`:112`) can never render:
 * `:154`'s 90 follows it with no await in between — `initFn` is fully synchronous — so
 * the browser never gets a paint between the two writes. The gaps between the values
 * that DO render are covered by the ambient ticker and the boot-phase anchors, not by
 * more reports.
 * @param {number} pct 0–100 progress percentage
 * @param {string} [label] Human-readable milestone label
 */
function reportProgress(pct, label) {
  setProgress(pct, label);
}

/**
 * Ambient creep between real milestones — the mode-entry twin of the boot splash's
 * fake ticker (`index.html:588-596`). The splash gets away with one hardcoded 90 cap;
 * this overlay has many more anchors, so each segment gets its own ceiling and the bar
 * stops one point below it. Only a real report (or dismissal) crosses an anchor.
 * @returns {void}
 */
function startModeTicker() {
  stopModeTicker();
  let lastTickAt = performance.now();
  modeTickerId = window.setInterval(() => {
    const now = performance.now();
    // * Advance by WALL CLOCK, not by one step per callback. The heaviest stretch of a
    // * cold entry (cart creation + `warmupBeforeRoundStart`, between the 96 and 100
    // * reports) blocks the main thread outright, and a starved interval fires once on
    // * release having lost every tick it slept through. Stepping by elapsed time makes
    // * that first callback repaint immediately instead of ~400ms later, which is the
    // * difference between the tail reading as a pause and reading as a freeze.
    const ticks = Math.max(1, Math.round((now - lastTickAt) / MODE_TICK_MS));
    lastTickAt = now;
    const ceiling = nextProgressAnchor(modeProgressValue);
    // * One point short: landing ON the ceiling would assert a milestone that has not
    // * fired — and at the top of the ladder that milestone is 100 ("Ready!"), which
    // * only bootstrap.js:484 / dismissModeEntryLoading may claim.
    const cap = ceiling - 1;
    if (modeProgressValue >= cap) return;
    const span = ceiling - modeProgressValue;
    // * Deterministic, unlike the splash's `Math.random() * 8`: this meter is a gate
    // * subject (`tools/loadshots.mjs` asserts a max gap between painted values), and
    // * random pacing would make that check flaky for no visible gain.
    const step = Math.max(span / MODE_TICKS_PER_SEGMENT, MODE_MIN_TICK_STEP) * ticks;
    setProgress(Math.min(modeProgressValue + step, cap));
  }, MODE_TICK_MS);
}

/** @returns {void} */
function stopModeTicker() {
  if (modeTickerId != null) {
    window.clearInterval(modeTickerId);
    modeTickerId = null;
  }
}

/* ── Mode-entry tip rotation (LOAD-TIPS-1) ── */

/**
 * Paints a random tip immediately; swaps only on long cold loads.
 * Reduced-motion: static first tip (no timer — aria-live is on the overlay).
 * @param {readonly string[]} tips
 */
function startModeMessageRotation(tips) {
  stopModeMessageRotation();
  if (!tips || tips.length === 0) return;
  let last = pickRandom(tips);
  if (modeSubtitleEl) modeSubtitleEl.textContent = last;
  if (prefersReducedMotion()) return;
  const nextMessage = () => {
    if (tips.length < 2) return last;
    let pick = last;
    while (pick === last) pick = pickRandom(tips);
    last = pick;
    return pick;
  };
  // * First swap at 1.2s (past cold min floor 720ms); then 2s so tips stay
  // * readable. Warm path (~200ms) never reaches a swap — one tip is enough.
  const rotate = (delay) => {
    modeMsgIntervalId = window.setTimeout(() => {
      if (modeSubtitleEl) modeSubtitleEl.textContent = nextMessage();
      rotate(2000);
    }, delay);
  };
  rotate(1200);
}

function stopModeMessageRotation() {
  if (modeMsgIntervalId != null) {
    window.clearTimeout(modeMsgIntervalId);
    modeMsgIntervalId = null;
  }
}

/**
 * Writes the poster title as a stacked span lockup.
 *
 * The ONLY path allowed to set `.cr-load__title` — a bare `textContent =` write
 * flattens the lockup back to one line, which is exactly how the arena path and
 * the quality overlay used to do it.
 *
 * Lines are joined by a real space text node so the element's `textContent` still
 * reads "SUNDIAL STATION": loadshots asserts it equals `THEME_COPY[theme].title`
 * character for character (tools/loadshots.mjs:1028-1040).
 * @param {string[]} lines
 * @returns {void}
 */
function setTitleLines(lines) {
  if (!modeTitleEl) return;
  const parts = Array.isArray(lines) && lines.length ? lines : [""];
  /** @type {Node[]} */
  const nodes = [];
  parts.forEach((line, i) => {
    if (i > 0) nodes.push(document.createTextNode(" "));
    const span = document.createElement("span");
    span.className = "cr-load__title-line";
    span.textContent = line;
    nodes.push(span);
  });
  modeTitleEl.replaceChildren(...nodes);
}

/**
 * @param {keyof typeof THEME_COPY} theme
 */
function applyTheme(theme, copy = THEME_COPY[theme] || THEME_COPY.classic) {
  ensureModeOverlay();
  modeOverlayEl.classList.remove("cr-load--solo", ...ARENA_THEME_CLASSES);
  modeOverlayEl.classList.add(`cr-load--${theme}`);

  setTitleLines(copy.titleLines || [copy.title]);
  if (modeKickerEl) modeKickerEl.textContent = copy.kicker;
  if (modeMetaEl) modeMetaEl.textContent = copy.meta || "";

  if (modeVisualSlot) {
    modeVisualSlot.replaceChildren();
    modeVisualSlot.appendChild(buildArenaMotif(copy === THEME_COPY.slickrockDivide ? "slickrockDivide" : theme));
  }

  startModeMessageRotation(LOAD_TIPS);
}

export function revealGameCanvas() {
  document.body.classList.remove("cr-boot-pending");
  const canvas = document.getElementById("game");
  if (canvas) canvas.style.opacity = "1";
}

/** @returns {any} */
function revealAppShell() {
  document.body.classList.remove("cr-boot-pending");
  const root = document.getElementById("cr-root");
  const canvas = document.getElementById("game");
  if (root) root.style.visibility = "visible";
  if (canvas) canvas.style.opacity = "1";
}

/**
 * Cap-200: whether the deferred boot-splash finish may call CartRave.show().
 * Returns false when play already hid #cr-root (or root is missing) so a late
 * show() cannot resurrect the DOM while menuVisible stays false.
 * @param {HTMLElement | null} [root]
 * @returns {boolean}
 */
export function shouldBootRevealMenu(root = document.getElementById("cr-root")) {
  if (!root) return false;
  return getComputedStyle(root).display !== "none";
}

export function dismissInitialBootSplash() {
  if (bootDismissed) return;
  bootDismissed = true;

  // * Production holds the splash so the crash animation reads as intentional;
  // * dev skips the hold — the app is typically ready in <1s and the wait only
  // * slows iteration. Returning players get a shorter hold: the crash impact
  // * finishes at 46% of the 2800ms loop (~1290ms), so 1300ms keeps the crash
  // * beat while dropping ~1.7s of artificial wait on every repeat launch.
  const returning = storageGet(STORAGE_KEYS.bootSeen) === "1";
  // * First visit still shows the crash beat (~1.3s of the loop) plus a short brand
  // * hold; 3s was pure friction after assets were already ready.
  const MIN_BOOT_MS = import.meta.env.DEV ? 0 : returning ? 1300 : 1600;
  const elapsed = performance.now() - (window.bootStartTime || 0);
  const delay = Math.max(0, MIN_BOOT_MS - elapsed);
  // * FV-BOOT-1 measure: floor wait is not the gate — module eval until this dismiss is.
  markBootPhase("boot-dismiss-armed", {
    minBootMs: MIN_BOOT_MS,
    elapsedMs: Math.round(elapsed),
    delayMs: Math.round(delay),
    returning,
  });

  setTimeout(() => {
    // 1. Stop the inline fake progress & msg timers
    // @ts-ignore
    if (window.bootTimer) { clearInterval(window.bootTimer); window.bootTimer = null; }
    // @ts-ignore
    if (window.bootMsgTimer) { clearInterval(window.bootMsgTimer); window.bootMsgTimer = null; }

    // 2. Force to 100% through the inline floor (BOOT-METER-1). Direct DOM writes used
    // * to leave bootProgress stale; noteBootMilestone(75/90) then painted backwards.
    // @ts-ignore — defined by the inline boot script in index.html.
    const bootFloor = window.__crBootFloor;
    if (typeof bootFloor === "function") {
      bootFloor(100);
    } else {
      const bar = document.getElementById('boot-seg-bar');
      if (bar) bar.setAttribute('aria-valuenow', '100');
      const bootFill = document.getElementById('cr-boot-fill');
      if (bootFill instanceof HTMLElement) bootFill.style.width = '100%';
      const bootPct = document.getElementById('cr-boot-pct');
      if (bootPct) bootPct.textContent = '100%';
    }

    // 3. Wait 200ms so the user sees it hit 100%, then fade out cleanly
    setTimeout(() => {
      const splash = document.getElementById('cr-boot-splash');
      if (splash) {
        splash.setAttribute('aria-busy', 'false');
        splash.classList.add('cr-load--exit', 'cr-load--hidden');
      }
      setTimeout(() => {
        revealAppShell();
        // * Cap-200: commitMenuHiddenForGame may have already CartRave.hide()'d;
        // * unconditional show() resurrects DOM while menuVisible stays false (false green).
        if (shouldBootRevealMenu()) window.CartRave?.show?.({ fromBootSplash: true });
        if (splash) splash.remove();
        storageSet(STORAGE_KEYS.bootSeen, "1");
        markBootPhase("boot-splash-dismissed", {
          tMs: Math.round(performance.now()),
        });
        // * Best-effort music start as the menu appears — succeeds where the
        // * browser's autoplay policy allows (e.g. returning users with media
        // * engagement); otherwise the first-gesture unlock in main.js covers it.
        window.__cartRaveTryStartMenuMusic?.();
      }, 420);
    }, 200);
  }, delay);
}

/**
 * Raises the boot splash bar to at least `pct` when a real milestone lands
 * (bundle parsed, cart GLB prefetched, menu wired). The inline fake ticker in
 * index.html keeps ambient motion between milestones; this only floors it so
 * the bar tracks actual readiness instead of pure decoration.
 * @param {number} pct
 */
export function noteBootMilestone(pct) {
  // * Gate on the splash ELEMENT, not bootDismissed: main.js calls
  // * dismissInitialBootSplash (which flips bootDismissed synchronously) right after
  // * the 45 milestone, but the splash stays visible for the boot hold + fade —
  // * the 75 (cart GLB prefetched) and 90 (menu wired) floors land in that window.
  if (typeof document === "undefined" || !document.getElementById("cr-boot-splash")) return;
  // @ts-ignore — defined by the inline boot script in index.html.
  window.__crBootFloor?.(pct);
}

/** Clears boot + mode-entry overlays (quit-to-menu, failed join, teardown). */
export function dismissAllLoadingOverlays() {
  void dismissInitialBootSplash();
  void dismissModeEntryLoading();
}

/**
 * @param {{ gameMode?: string | null, levelId?: string | null, backfillBootMarks?: (() => boolean) | null }} opts
 */
function showModeEntryLoading(opts = {}) {
  // * Theme is driven by levelId only — gameMode is ignored.
  const resolvedLevel = resolveLevelId(
    opts.levelId ?? (storageGet(LEVEL_STORAGE_KEY)),
  );
  const theme = resolvedLevel === "classicRecord" || resolvedLevel === "testArena"
    ? "classic" : resolvedLevel;
  if (theme === "slickrockDivide") applyTheme("classic", THEME_COPY.slickrockDivide);
  else applyTheme(theme);
  modeEntryVisible = true;
  modeEntryShowGen += 1;
  modeOverlayEl.classList.remove("cr-load--hidden", "cr-load--exit");
  modeOverlayEl.setAttribute("aria-busy", "true");
  // * FV-LOAD-1b: suppress auto-quality for the whole overlay window so entry freezes
  // * cannot demote the session (cap-229 high→medium during Cart Rave countdown).
  noteModeEntryShown();
  // * Drop the floor before the first write, or the previous session's 100 sticks.
  // * No label — LOAD-TIPS-1 owns the subtitle until a real milestone reports one.
  // * "Starting..." was dead air that stomped the tip on every warm flash.
  modeProgressValue = 0;
  setProgress(0);

  // * Subscribe BEFORE backfilling: a mark that lands between the two is then merely a
  // * duplicate raise, which the floor absorbs, rather than a lost anchor.
  modeBootPhaseOff?.();
  modeBootPhaseOff = onBootPhase((name) => {
    const pct = BOOT_PHASE_ANCHORS[name];
    // * No label — the flavour-line rotation owns the subtitle.
    if (pct != null) setProgress(pct);
  });

  // * History is only valid when a cold-load is genuinely still in flight (this overlay
  // * joined it late — `?harness=1` starts one at main.js:5667, before the overlay
  // * exists). `performance` marks live for the whole page, so replaying them on a
  // * SECOND play entry — or on world-warm-but-arena-stale — would pin the bar at 85
  // * through a real arena rebuild. That is worse than the bug being fixed.
  if (opts.backfillBootMarks?.() === true) {
    let seen = 0;
    for (const mark of readBootTimeline()) {
      const pct = BOOT_PHASE_ANCHORS[mark.name];
      if (pct != null && pct > seen) seen = pct;
    }
    if (seen > 0) setProgress(seen);
  }
}

/** @returns {Promise<void>} */
function dismissModeEntryLoading() {
  stopModeMessageRotation();
  // * Any dismissal ends ambient motion, including the quit-to-menu / failed-join path
  // * (dismissAllLoadingOverlays) that runs while a mode-entry task is still in flight.
  stopModeTicker();

  if (!modeEntryVisible) return Promise.resolve();
  ensureModeOverlay();

  setProgress(100, "Ready");

  const dismissGen = modeEntryShowGen;
  return new Promise((resolve) => {
    const finish = () => {
      if (dismissGen !== modeEntryShowGen) {
        // * A newer show owns the overlay — settle this dismissal without touching
        // * the DOM or flushing the new session's waiters.
        resolve();
        return;
      }
      modeEntryVisible = false;
      modeOverlayEl.setAttribute("aria-busy", "false");
      modeOverlayEl.classList.add("cr-load--hidden");
      modeOverlayEl.classList.remove("cr-load--exit");
      // * Start the 2s post-entry grace; sample ring clears when it ends.
      noteModeEntryHidden();
      resolve();
      // * Release anyone gating on the overlay being gone (e.g. the solo countdown,
      // * which must not begin ticking behind the loading screen).
      const waiters = modeEntryHiddenWaiters;
      modeEntryHiddenWaiters = [];
      for (const w of waiters) {
        try { w(); } catch { /* a waiter must never break dismissal */ }
      }
    };

    if (prefersReducedMotion()) {
      finish();
      return;
    }

    // * Run-5 "loading → level is rough": the old cadence (exit at 180ms, opacity
    // * fade only after a further FADE_MS) left a dead, panel-less dark overlay on
    // * screen for ~400ms. Overlap instead — the panel slap-exit starts almost
    // * immediately and the whole-overlay fade begins mid-slap, so the level
    // * resolves in continuous motion (~540ms total instead of ~860ms).
    window.setTimeout(() => {
      if (dismissGen !== modeEntryShowGen) {
        resolve();
        return;
      }
      modeOverlayEl.classList.add("cr-load--exit");
      window.setTimeout(finish, 160);
    }, 120);
  });
}

/**
 * Yields until `frames` frames have actually been painted.
 *
 * One rAF callback runs *before* the frame it belongs to is painted, so a paint is
 * only confirmed once the *next* rAF fires — hence `frames + 1` chained callbacks.
 * Used both to get an overlay on screen before blocking work (frames = 1) and to
 * hold it across the first expensive post-swap frames (shader link + first draw).
 * @param {number} [frames=1] Painted frames to wait for (clamped to >= 1).
 * @returns {Promise<void>}
 */
export function waitForPaintedFrames(frames = 1) {
  const target = Math.max(1, Math.floor(frames));
  return new Promise((resolve) => {
    let remaining = target + 1;
    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * Yields until the browser has painted (avoids microtask-before-paint jank).
 * @returns {Promise<void>}
 */
export function yieldForPaint() {
  return waitForPaintedFrames(1);
}

/**
 * Holds the overlay until the min visible budget has elapsed since show.
 * @param {number} shownAt `performance.now()` when the overlay was shown.
 * @param {number} [minMs=MIN_MODE_ENTRY_VISIBLE_MS]
 * @returns {Promise<void>}
 */
async function ensureMinModeEntryVisible(shownAt, minMs = MIN_MODE_ENTRY_VISIBLE_MS) {
  const remaining = minMs - (performance.now() - shownAt);
  if (remaining > 0) {
    await new Promise((resolve) => {
      window.setTimeout(resolve, remaining);
    });
  }
}

/**
 * @param {(reportProgress: (pct: number, label: string, meta?: { warm?: boolean }) => void) => Promise<void> | void} task
 * @param {{ gameMode?: string | null, levelId?: string | null, onShown?: () => void, minVisibleMs?: number | null, backfillBootMarks?: (() => boolean) | null }} opts
 *   `minVisibleMs` — override the floor (e.g. warm path). Pass null to decide inside task via report.
 *   `backfillBootMarks` — predicate: may already-stamped boot marks seed the meter? True
 *   only while a world bootstrap is genuinely in flight. Passed in rather than imported —
 *   `bootstrap.js` imports this module, so reading its state here would be a cycle.
 * @returns {Promise<void>}
 */
export async function withModeEntryLoading(task, opts = {}) {
  const { gameMode, levelId, onShown, backfillBootMarks } = opts;
  const isOwner = modeEntryDepth === 0;
  modeEntryDepth += 1;
  /** @type {{ minVisibleMs: number }} */
  const loadMeta = {
    minVisibleMs: typeof opts.minVisibleMs === "number"
      ? opts.minVisibleMs
      : MIN_MODE_ENTRY_VISIBLE_MS,
  };

  if (isOwner) {
    modeEntryShownAt = performance.now();
    showModeEntryLoading({ gameMode, levelId, backfillBootMarks });
    startModeTicker();
    onShown?.();
    await yieldForPaint();
  }

  /**
   * Progress reporter; optional 3rd arg `{ warm: true }` shortens the min-visible floor.
   * @param {number} pct
   * @param {string} label
   * @param {{ warm?: boolean }} [meta]
   */
  const report = (pct, label, meta) => {
    reportProgress(pct, label);
    if (meta?.warm) loadMeta.minVisibleMs = MIN_MODE_ENTRY_WARM_MS;
  };

  try {
    await task(report);
  } catch (err) {
    // * Console tags stay [CartRave] until the brand cutover (style guide §7).
    console.error("[CartRave] Mode entry bootstrap failed:", err);
    throw err;
  } finally {
    modeEntryDepth -= 1;
    if (isOwner) {
      // * Before the awaits, and owner-only: the task may have thrown, and a nested
      // * call must never tear down the owner's ticker. Leaving either alive leaks a
      // * timer past the overlay (and past the test that runs it).
      stopModeTicker();
      modeBootPhaseOff?.();
      modeBootPhaseOff = null;
      await ensureMinModeEntryVisible(modeEntryShownAt, loadMeta.minVisibleMs);
      await dismissModeEntryLoading();
    }
  }
}

/**
 * Resolves once the mode-entry loading overlay has fully dismissed — or immediately
 * if it is not currently shown. Lets callers hold an action until the loading screen
 * is gone (the solo round countdown uses this so its reveal isn't hidden behind the
 * overlay, i.e. "loading ends before the round starts").
 * @returns {Promise<void>}
 */
export function whenModeEntryHidden() {
  if (!modeEntryVisible) return Promise.resolve();
  return new Promise((resolve) => {
    modeEntryHiddenWaiters.push(resolve);
  });
}

export function initLoadingScreen() {
  ensureModeOverlay();
}

/**
 * Shows the mode-entry loading overlay with quality-apply copy.
 * Call before triggering a page reload so the user sees a brief transition.
 * No-op if the overlay does not exist (initLoadingScreen not yet called).
 */
export function showQualityApplyLoading() {
  ensureModeOverlay();
  stopModeMessageRotation();
  stopModeTicker();
  if (!modeOverlayEl) return;

  // * Strip level-specific themes so the panel renders neutral.
  modeOverlayEl.classList.remove(
    "cr-load--solo",
    ...ARENA_THEME_CLASSES,
    "cr-load--hidden",
    "cr-load--exit",
  );
  modeOverlayEl.classList.add("cr-load--classic");
  modeOverlayEl.setAttribute("aria-busy", "true");

  modeVisualSlot?.replaceChildren(buildArenaMotif("quality"));

  // * Through the same helper as the arena path — a raw textContent write here
  // * would leave the quality overlay as the one screen without the lockup.
  setTitleLines(["QUALITY"]);
  if (modeKickerEl) modeKickerEl.textContent = "ADJUSTING THE HOUSE LIGHTS";
  if (modeMetaEl) modeMetaEl.textContent = "";
  if (modeSubtitleEl) modeSubtitleEl.textContent = "Applying quality settings…";
  setProgress(100, "Applying…");
  modeEntryShownAt = performance.now();
  modeEntryVisible = true;
  modeEntryShowGen += 1;
}
