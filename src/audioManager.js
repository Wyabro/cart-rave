// audioManager.js — Howler-based audio manager with volume categories, music, and spatial SFX.
// Replaces the HTMLAudio music system in audio.js. Procedural stings live in sfxSynth.js.

import { raveMusicFrame } from "./music/raveSync.js";
import { Howl, Howler } from "howler";
import { createAudioOutput } from "./audioOutput.js";

import { CONFIG } from "./config.js";
import { cupSceneActive } from "./orchestration/cupDirection.js";
import { getEffectiveMaxSpeed } from "./directives/directiveModifiers.js";
import { getDesktopBridge, isDesktopRuntime } from "./utils/desktopBridge.js";

// === Volume state (single source of truth for main.js + procedural SFX) ===

import { audioStore } from "./stores/audioStore.js";

// Sync initial values from audioStore
const _initialAudio = audioStore.getState();

/**
 * * Store volumes live in 0..AUDIO_VOLUME_MAX (1.15); Howler only accepts 0..1. Clamp at
 * * this boundary — NOT by dividing by AUDIO_VOLUME_MAX, which decayed saved volume by
 * * ~1/1.15 on every page load the last time that was tried (see main.js § volume restore).
 * *
 * * Why a >1 value is dangerous rather than merely ignored: Howler's volume() setter gates
 * * on `vol >= 0 && vol <= 1` and otherwise falls through to its GETTER branch — it returns
 * * a number, writes nothing, and never throws, so every try/catch around a volume() call
 * * in this file is blind to it. Meanwhile the Howl CONSTRUCTOR does not validate at all,
 * * so a >1 value lands in `_volume` intact; each Sound inherits it and writes
 * * `node.volume = _volume * Howler.volume()` on play — including at every loop restart.
 * * That write throws IndexSizeError, leaving a freshly created <audio> element at its
 * * DEFAULT volume of 1.0 — full scale, far louder than the player asked for, and
 * * unfixable afterwards because the setter refuses the poisoned value forever.
 * * That is MENU-MUSIC-VOL-1.
 * @param {number} v Store-domain volume.
 * @returns {number} A volume Howler will actually apply.
 */
function howlerVol(v) {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

let _sfxVol = howlerVol(_initialAudio.sfxVolume);
let _voiceVol = howlerVol(_initialAudio.voiceVolume);
let _musicVol = howlerVol(_initialAudio.musicVolume);
let _isMuted = _initialAudio.isMuted;

// * AUDIO-MIX-BALANCE-1: in-game music sits under SFX/announcer — authored multiplier
// * on the music-slider gain, applied only to gameMusicTracks (menu keeps full value).
const GAME_MUSIC_GAIN = Math.max(0, Math.min(1, CONFIG.audio?.gameMusicGain ?? 1));

// * MENU-MUSIC-GAIN-1: authored multiplier on the music-slider gain for MENU tracks.
const MENU_MUSIC_GAIN = Math.max(0, Math.min(1, CONFIG.audio?.menuMusicGain ?? 1));

/** Final Howler volume for a menu music track (mute is applied by callers). */
function menuMusicVol() {
  return Math.min(1, _musicVol * MENU_MUSIC_GAIN * duckGain);
}

/** Final Howler volume for an in-game music track. */
function gameMusicVol() {
  return _isMuted ? 0 : Math.min(1, _musicVol * GAME_MUSIC_GAIN * playlistGain * duckGain);
}

// Subscribe to store updates for reactive volume adjustments
audioStore.subscribe((state) => {
  _musicVol = howlerVol(state.musicVolume);
  _sfxVol = howlerVol(state.sfxVolume);
  _voiceVol = howlerVol(state.voiceVolume);
  _isMuted = state.isMuted;
  applyAllVolumes();
});

// === Howler instances ===

/** @type {Howl[]} */
let menuMusicTracks = [];
let currentMenuTrackIdx = 0;
/** Whether the menu music was requested to play (set true by playMenuMusic, false by stopMenuMusic). */
let _menuMusicShouldPlay = false;

/** @returns {Howl | null} */
function currentMenuHowl() {
  return menuMusicTracks[currentMenuTrackIdx] ?? null;
}

/** @param {(howl: Howl) => void} fn */
function forEachMenuHowl(fn) {
  for (const h of menuMusicTracks) {
    if (h) fn(h);
  }
}

/** True when a menu Howl is actually audible — not an in-flight autoplay play(). */
function menuHowlIsAudible(howl) {
  if (!howl) return false;
  try {
    // * Howler html5 setParams() clears _paused (playing() true) and holds
    // * _playLock until the media play() promise settles. A blocked autoplay
    // * play() is not audible; treating it as playing() dropped the first-click
    // * retry on first visit (MENU-MUSIC-FIRST-1).
    if (/** @type {any} */ (howl)._playLock) return false;
    return Boolean(howl.playing());
  } catch {
    return false;
  }
}

/** @returns {boolean} */
function anyMenuHowlPlaying() {
  return menuMusicTracks.some((h) => menuHowlIsAudible(h));
}

/**
 * Re-issue HTMLMediaElement.play() on an in-flight or queued Howl without
 * allocating a second Sound. Must run on the first-click stack so Chrome
 * attributes the play() to user activation.
 * @param {Howl | null | undefined} howl
 */
function kickMenuHtml5Play(howl) {
  const sounds = howl?._sounds;
  if (!Array.isArray(sounds)) return;
  for (const s of sounds) {
    const el = s?._node;
    if (!(el instanceof HTMLMediaElement)) continue;
    try {
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch { /* ignore */ }
  }
}

/** @type {Howl[]} */
let gameMusicTracks = [];
/** @type {string[]} */
let gameMusicNames = [];
/**
 * Game playlist URLs registered at boot. Howls are not created until the first
 * {@link playGameMusic} so menu music can fetch without competing for bandwidth.
 * @type {(string | string[])[] | null}
 */
let pendingGamePlaylistUrls = null;
let currentGameTrackIdx = -1;
let gameMusicPlaying = false;
// These stems follow the host clock. A guest can enter partway through a cue
// without replaying its opening or sending an extra message.
let countdown, closeFinish, suddenBreak;
let playlistGain = 1;
// One envelope across streamed tracks and the synchronized finish layers.
let duckGain = 1;
let duckUntil = 0;

function finishVolume(gain) {
  return _isMuted ? 0 : _musicVol * gain * duckGain;
}

function finishStem(src, duration) {
  if (!src) return null;
  const sound = new Howl({ src: [src], volume: finishVolume(1), pool: 1 });
  return { sound, id: null, duration, gain: 1 };
}

export function registerFinishMusic(ten, close, sudden) {
  for (const stem of [countdown, closeFinish, suddenBreak]) stem?.sound.unload();
  countdown = finishStem(ten, 10000);
  closeFinish = finishStem(close, 15000);
  suddenBreak = finishStem(sudden, 10110);
}

function syncStem(stem, positionMs, gain = 1) {
  if (!stem) return;
  const { sound, id, duration } = stem;
  if (!(positionMs >= 0 && positionMs < duration)) {
    if (id != null) sound.stop(id);
    stem.id = null;
    return;
  }
  if (sound.state() !== "loaded") return;
  if (id == null || stem.gain !== gain) {
    stem.gain = gain;
    sound.volume(finishVolume(gain));
  }
  const offset = positionMs / 1000;
  if (id == null) {
    if (duration - positionMs < 150) return;
    if (offset > .04) sound.seek(offset);
    stem.id = sound.play();
  } else if (Math.abs(Number(sound.seek(id)) - offset) > .18) {
    sound.seek(offset, id);
  }
}

// Never raise the playlist over a voice duck. Its release reads gameMusicVol().
function mixPlaylist(gain) {
  if (playlistGain === gain) return;
  playlistGain = gain;
  const track = gameMusicTracks[currentGameTrackIdx];
  if (!track || !gameMusicPlaying || _tabHidden) return;
  const current = Number(track.volume());
  const target = gameMusicVol();
  if (!_duckTimer || current > target) track.fade(current, target, gain < .2 ? 240 : 450);
}

export function updateFinishMusic(remainingMs, scores = null, sudden = false) {
  if (!countdown) return;
  const audible = !_isMuted && !_tabHidden && gameMusicPlaying && _musicVol > 0;
  const timed = audible && !sudden && remainingMs > 0 && remainingMs <= 15000;
  const overtime = audible && sudden && remainingMs <= 0 && remainingMs > -10110;
  let first = 0, second = 0;
  if (timed && scores) {
    for (let i = 0; i < 4; i++) {
      const score = Number(scores[i] || 0);
      if (score > first) { second = first; first = score; }
      else if (score > second) second = score;
    }
  }
  const close = timed && first > 0 && first - second <= 2;
  syncStem(closeFinish, close ? 15000 - remainingMs : -1);
  syncStem(suddenBreak, overtime ? -remainingMs : -1);
  const building = close && closeFinish?.id != null;
  const tied = building && first === second;
  // Leave a short rest for the sudden-death call. Keep the familiar final
  // ten seconds unchanged for a runaway lead or a missing music asset.
  const rest = tied && remainingMs < 450;
  syncStem(countdown, timed && !rest ? 10000 - remainingMs : -1, building ? .615 : 1);
  let gain = 1;
  if (building) gain = remainingMs > 10000 ? .62 : .32;
  if (tied && remainingMs <= 10000) gain = remainingMs < 1000 ? 0 : .16;
  if (overtime && suddenBreak?.id != null) gain = remainingMs > -1500 ? .12 : .61;
  mixPlaylist(gain);
}

/** True while document is hidden — music paused, Howler + THREE listener silenced. */
let _tabHidden = typeof document !== "undefined" ? document.hidden : false;
/** True while we suspended Howler.ctx due to backgrounding/focus loss. */
let _backgroundSuspendedCtx = false;
/** Teardown for the currently installed visibility/focus listeners (re-init safe). */
/** @type {(() => void) | null} */
let _cleanupVisibilityGuard = null;
/** Teardown for the currently attached AudioContext statechange listener. */
/** @type {(() => void) | null} */
let _cleanupCtxStateChange = null;
/** Resume menu music on focus if it was playing (or requested) when we hid. */
let _resumeMenuOnVisible = false;
/** Resume game music on focus if a track was playing when we hid. */
let _resumeGameOnVisible = false;
/** Optional THREE.AudioListener for procedural SFX mute while tabbed away. */
/** @type {(() => { setMasterVolume?: (v: number) => void } | null) | null} */
let _getAudioListener = null;
/** @type {Record<string, Howl>} */
const sfxRegistry = {};

// A group volume write resets active Howler voices, including distant carts.
// Keep their relative levels through slider changes, mute and restore.
/** @type {WeakMap<Howl, Map<number, number>>} */
const voiceLevels = new WeakMap();

function setVoiceLevel(sound, id, level) {
  const trim = howlerVol(level);
  if (sound !== sfxRegistry.cartRoll) voiceLevels.get(sound)?.set(id, trim);
  sound.volume(sound.volume() * trim, id);
}

// Per-key trims at the category fader. Unity is the default.
const _DEFAULT_SFX_VOLUMES = {
  cartCrash: 1.0,
  boost: 1.0,
  hop: 1.0,
  floor: 1.0,
  chargeUp: 1.0,
  countdown_3: 1.0,
  countdown_2: 1.0,
  countdown_1: 1.0,
  countdown_go: 1.0,
  // Leave room for the crash, the player's boost and objective feedback.
  quickStop: .84,
  wetWheels: .85,
  respawn: .89,
  death: .89,
  // Pickups and spills otherwise disappear under a loaded cart.
  basketLight: 1.18,
  basketHeavy: 1.18,
  grocerySpill: 1.22,
  // Match the outlying PA takes to the rest of their callouts.
  announcer_last_call_01: .83,
  announcer_last_call_02: 1.21,
  announcer_spill_rush_01: .87,
  announcer_spill_rush_02: 1.23,
  announcer_close_call_01: 1.24,
  announcer_critical_ko_02: 1.18,
};

// * Per-SFX volume multipliers. Initialized from _DEFAULT_SFX_VOLUMES; dev Tweakpane overrides.
/** @type {Record<string, number>} */
const _sfxPerVolumes = { ..._DEFAULT_SFX_VOLUMES };

/**
 * * Applies volume to all per-track Howl instances, factoring in per-SFX multipliers.
 */
function applySfxVolumes() {
  for (const [key, sound] of Object.entries(sfxRegistry)) {
    const perVol = _sfxPerVolumes[key] ?? _DEFAULT_SFX_VOLUMES[key] ?? 1;
    // * Clamp the PRODUCT, not just the category volume — a dev Tweakpane perVol
    // * above 1 can push a legal slider value back over the line on its own.
    // * "The Store PA" voice takes ride the VOICE bus: announcer_* keys follow
    // * _voiceVol, everything else follows _sfxVol (countdown, kill confirm,
    // * crash/boost/hop stay on SFX).
    const base = key.startsWith("announcer_") ? _voiceVol : _sfxVol;
    const volume = _isMuted ? 0 : howlerVol(base * perVol);
    sound.volume(volume);
    for (const [id, trim] of voiceLevels.get(sound) ?? []) {
      sound.volume(volume * trim, id);
    }
    if (key === "cartRoll" && wheelId != null) {
      if (!volume) stopWheelRoll();
      else sound.volume(volume * wheelGain(wheelStep), wheelId);
    }
  }
}

// * Dev-only: block music autostart on Vite full reload until first interaction.
let devMusicGate = !import.meta.env.DEV;
function installDevMusicGate() {
  if (!import.meta.env.DEV || devMusicGate) return;
  const unlock = () => { devMusicGate = true; };
  window.addEventListener("pointerdown", unlock, { capture: true, once: true });
  window.addEventListener("keydown", unlock, { capture: true, once: true });
}

// === Music low-pass (SD-MUSIC-LPF-1) ===
// * Music runs as html5-streamed <audio> elements OUTSIDE the WebAudio graph
// * (2 MB/track; buffered mode would cost ~40 MB decoded RAM and block playback on
// * download). Low-pass therefore routes each element into a shared BiquadFilter via
// * createMediaElementSource. That routing has gone SILENT across multiple iOS
// * releases (WebKit 203435 / 261668 / 836531), so it is gated off on Apple/WebKit —
// * SD music stays full-band there rather than risk muted music.

/** Sudden Death low-pass cutoff (Hz). Taste knob — playtest verifies. */
const MUSIC_LPF_CUTOFF_ON = 280;
/** Fully-open cutoff (Hz) — transparent for Opus content. */
const MUSIC_LPF_CUTOFF_OFF = 20000;
let driveCutoff = MUSIC_LPF_CUTOFF_OFF;
/** setTargetAtTime time constant (s) for the cutoff glide in/out. */
const MUSIC_LPF_RAMP_TC = 0.15;

/**
 * True when this platform can route streamed music through the WebAudio graph.
 * Computed lazily but assigned ONCE in initAudioManager — never re-evaluated.
 * A lazy per-Howl probe would be wrong: howler returns <audio> elements to a
 * shared pool on unload(), so one successful wrap on a supported platform would
 * route every future reuse of that element through the graph forever.
 * @returns {boolean}
 */
function detectMusicLpSupported() {
  try {
    if (typeof navigator === "undefined") return true;
    const isAppleWebKit = /Apple/i.test(navigator.vendor ?? "")
      && /(iPhone|iPad|iPod|Mac)/i.test(navigator.userAgent ?? "");
    return !isAppleWebKit;
  } catch {
    return true;
  }
}

/** Whether music elements can be routed through the graph (set in initAudioManager). */
let _musicLpSupported = false;
/** AudioContext the music filter chain lives on (null until initialized). */
/** @type {AudioContext | null} */
let _musicCtx = null;
/** Shared music-only low-pass filter; null when unsupported / not initialized. */
/** @type {BiquadFilterNode | null} */
let _musicFilter = null;
let _musicLpActive = false;
/** Pending transient low-pass pulse timer (null when no hit-dip is active). */
let _musicLpPulseTimer = null;
/** Music <audio> elements already routed into _musicFilter (reuse guard). */
/** @type {Set<HTMLMediaElement>} */
const _wrappedMusicElements = new Set();

/** @param {AudioContext | null | undefined} ctx */
function musicCtxIsLive(ctx) {
  return Boolean(ctx && ctx.state !== "closed");
}

/**
 * Wire (or re-wire) the music LPF bus onto a live AudioContext.
 * Returns false when the platform cannot host the filter — callers must then
 * leave html5 music on the direct speaker path (audible, no SD muffling).
 * @param {AudioContext} audioContext
 * @returns {boolean}
 */
function buildMusicLpGraph(audioContext) {
  if (!_musicLpSupported || typeof audioContext.createBiquadFilter !== "function") {
    _musicFilter = null;
    _musicCtx = null;
    return false;
  }
  if (!musicCtxIsLive(audioContext)) {
    _musicFilter = null;
    _musicCtx = null;
    return false;
  }
  _musicFilter = audioContext.createBiquadFilter();
  _musicFilter.type = "lowpass";
  driveCutoff = MUSIC_LPF_CUTOFF_OFF;
  _musicFilter.frequency.value = _musicLpActive
    ? MUSIC_LPF_CUTOFF_ON
    : MUSIC_LPF_CUTOFF_OFF;
  // * Howler.masterGain must already exist on this same live context.
  _musicFilter.connect(Howler.masterGain);
  _musicCtx = audioContext;
  return true;
}

/**
 * Make sure the music LPF bus is attached to a LIVE AudioContext.
 * Howler._unlockAudio may close a shared context when sampleRate !== 44100
 * (unless we pin _mobileUnloaded in initAudioManager). A closed stash leaves
 * createMediaElementSource disconnecting <audio> from speakers into a dead
 * graph — permanent silence. Prefer the live Howler.ctx; if nothing is live,
 * disable LPF so wrapMusicElements skips and music stays on the direct path.
 * @returns {boolean}
 */
function ensureMusicLpGraph() {
  if (!_musicLpSupported) return false;
  if (musicCtxIsLive(_musicCtx) && _musicFilter) return true;

  const live = musicCtxIsLive(Howler.ctx) ? Howler.ctx : null;
  if (!live) {
    _musicFilter = null;
    _musicCtx = null;
    return false;
  }
  // * After Howler.unload(), setupAudioContext recreates masterGain on the new
  // * ctx. If masterGain is missing, rebuild it the same way init does.
  if (!Howler.masterGain) {
    Howler.masterGain = live.createGain();
    Howler.masterGain.gain.setValueAtTime(Howler._volume, live.currentTime);
    Howler.masterGain.connect(createAudioOutput(live));
  }
  return buildMusicLpGraph(live);
}

/**
 * Route a music Howl's html5 <audio> elements through the shared low-pass filter.
 * Howler creates the pooled element in load(). Lazy tracks need a second
 * check at playback, once the element exists.
 * Never calls createMediaElementSource on a closed context — that permanently
 * detaches the element from speakers with no recovery path.
 * @param {Howl | null | undefined} howl
 */
function wrapMusicElements(howl) {
  if (!_musicLpSupported) return;
  if (!ensureMusicLpGraph()) return;
  if (!musicCtxIsLive(_musicCtx) || !_musicFilter) return;
  const sounds = howl?._sounds;
  if (!Array.isArray(sounds)) return;
  for (const s of sounds) {
    const el = s?._node;
    // * Only html5 music Howls reach here; a hypothetical webAudio Howl would
    // * expose a gain node, and createMediaElementSource would throw on it.
    if (!(el instanceof HTMLMediaElement)) continue;
    if (_wrappedMusicElements.has(el)) continue;
    try {
      const src = _musicCtx.createMediaElementSource(el);
      src.connect(_musicFilter);
      _wrappedMusicElements.add(el);
    } catch {
      // * Element may already be sourced or the graph is unusable — leave it
      // * on the direct path; the LPF just won't apply to this element.
    }
  }
}

// === Initialization ===

/**
 * Sets the shared AudioContext for Howler and applies initial volume.
 * Must be called after THREE.AudioListener is created (before any Howl instantiation).
 * @param {AudioContext} audioContext
 * @param {{ getAudioListener?: () => { setMasterVolume?: (v: number) => void, gain?: GainNode } | null }} [opts]
 */
export function initAudioManager(audioContext, opts = {}) {
  Howler.ctx = audioContext;
  // Howler's 30s idle timer only sees its own Web Audio effects. Suspending
  // this shared context also silences cinematic cues and routed menu music.
  // The page visibility guard handles background audio for the whole game.
  Howler.autoSuspend = false;
  // * Pin Howler's mobile sample-rate reload BEFORE any Howl is constructed.
  // * howler.js _unlockAudio (howler.js ~315): when ctx.sampleRate !== 44100 it
  // * calls Howler.unload(), which closes THIS shared THREE context and creates
  // * a new one. Desktop Chrome is often 48000. After SD-MUSIC-LPF-1, music html5
  // * elements are routed via createMediaElementSource into the stashed ctx —
  // * a closed stash = permanent silence (element leaves the speaker path;
  // * currentTime stuck; master RMS 0). We keep the device sample rate on purpose;
  // * the Mobile-Safari sampleRate dance is wrong for a shared THREE context.
  Howler._mobileUnloaded = true;
  // * Manually wire masterGain — Howler's setupAudioContext() only fires
  // * when !Howler.ctx, but we pre-seed ctx to share THREE's AudioContext.
  Howler.masterGain = audioContext.createGain();
  Howler.masterGain.gain.setValueAtTime(Howler._volume, audioContext.currentTime);
  Howler.masterGain.connect(createAudioOutput(audioContext, opts.getAudioListener?.()?.gain));
  // * Music low-pass bus (SD-MUSIC-LPF-1): music <audio> elements join the graph
  // * here so Sudden Death can filter them. Decided once — see detectMusicLpSupported.
  _musicLpSupported = detectMusicLpSupported();
  _musicLpActive = false;
  buildMusicLpGraph(audioContext);
  // * Menu music + up to 4 game tracks + SFX share Howler's HTML5 pool.
  // * Default 10-slot pool only fills as objects are released, so pre-populate it.
  Howler.html5PoolSize = 40;
  for (let i = 0; i < 35; i += 1) {
    const a = new Audio();
    // @ts-expect-error - custom property for Howler audio pool priming
    a._unlocked = true;
    Howler._html5AudioPool.push(a);
  }
  Howler.autoUnlock = true;
  _backgroundSuspendedCtx = false;
  installDevMusicGate();
  if (opts.getAudioListener) _getAudioListener = opts.getAudioListener;
  installPageVisibilityAudioGuard();
  applyAllVolumes();

  // * Autoplay policy workaround: if menu music was requested before the AudioContext
  // * was running (e.g. first page load), re-trigger play when the context resumes.
  // * Never revive menu over an active game playlist (late ctx.resume races after Solo).
  _cleanupCtxStateChange?.();
  const onCtxStateChange = () => {
    // A boot or gesture unlock can resolve after the window has lost focus.
    if (audioContext !== Howler.ctx || audioContext.state !== "running") return;
    if (_tabHidden) {
      syncBackgroundAudioContext();
      return;
    }
    const menu = currentMenuHowl();
    if (
      _menuMusicShouldPlay
      && !gameMusicPlaying
      && menu
      && !menu.playing()
    ) {
      startMenuTrack(menu);
    }
  };
  audioContext.addEventListener("statechange", onCtxStateChange);
  _cleanupCtxStateChange = () => {
    try { audioContext.removeEventListener?.("statechange", onCtxStateChange); } catch { /* ignore */ }
  };
}

/**
 * Drop stale queued Howler pause actions left behind when pause() ran while
 * an HTML5 play() promise held `_playLock`. Prevents a later queue drain from
 * pausing music after focus has already returned.
 * @param {Howl | null | undefined} howl
 */
function clearQueuedPauses(howl) {
  const queue = /** @type {{ event?: string }[] | undefined} */ (/** @type {any} */ (howl)?._queue);
  if (!Array.isArray(queue) || queue.length === 0) return;
  for (let i = queue.length - 1; i >= 0; i -= 1) {
    if (queue[i]?.event === "pause") queue.splice(i, 1);
  }
}

// A visible cinematic advances on native blur. Its own visibility handler
// stops and re-cues dialogue on minimize. Keep the clock available in both
// cases while Howler and the THREE listener are muted.
function shouldSuspendAudioContext() {
  return _tabHidden && !cupSceneActive();
}

// A rapid switch can settle suspend() and resume() in either order. Check
// the live state of the same context after each transition.
function syncBackgroundAudioContext(wasHidden = false) {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") {
    _backgroundSuspendedCtx = false;
    return;
  }

  if (shouldSuspendAudioContext()) {
    if (ctx.state === "running" && typeof ctx.suspend === "function") {
      _backgroundSuspendedCtx = true;
      try {
        const p = ctx.suspend();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (ctx === Howler.ctx && ctx.state === "suspended" && !shouldSuspendAudioContext()) {
              syncBackgroundAudioContext(true);
            }
          }).catch(() => {});
        }
      } catch { /* ignore */ }
    }
    return;
  }

  if (typeof ctx.resume === "function" && (_backgroundSuspendedCtx || (wasHidden && ctx.state === "suspended"))) {
    const onResumed = () => {
      if (ctx !== Howler.ctx || ctx.state !== "running") return;
      if (shouldSuspendAudioContext()) {
        syncBackgroundAudioContext();
        return;
      }
      _backgroundSuspendedCtx = false;
      Howler.state = "running";
      const howls = /** @type {any[]} */ (/** @type {any} */ (Howler)._howls);
      if (Array.isArray(howls)) {
        for (const h of howls) {
          try { h?._emit?.("resume"); } catch { /* ignore */ }
        }
      }
    };
    try {
      const p = ctx.resume();
      if (p && typeof p.then === "function") {
        // A rejected request cannot clear a newer suspension or a new context.
        p.then(onResumed).catch(() => {});
      } else {
        onResumed();
      }
    } catch { /* ignore */ }
  } else if (ctx.state === "running") {
    _backgroundSuspendedCtx = false;
  }
}

/**
 * Pause/silence audio while the tab is hidden; resume on focus without touching user mute.
 * Does not write localStorage — user mute preference is separate.
 */
function installPageVisibilityAudioGuard() {
  if (typeof document === "undefined") return;

  _cleanupVisibilityGuard?.();
  let disposed = false;
  let _windowBlurred = false;

  const applyTabAudioState = () => {
    const wasHidden = _tabHidden;
    _tabHidden = document.hidden || _windowBlurred;

    if (_tabHidden) {
      updateWheelRoll(0);
      updateFinishMusic(0);
      // * Remember intent even if decode hadn't started playing yet.
      _resumeMenuOnVisible = Boolean(_menuMusicShouldPlay && menuMusicTracks.length);
      forEachMenuHowl((h) => {
        if (h.playing()) {
          try { h.pause(); } catch { /* ignore */ }
        }
      });

      const track = gameMusicTracks[currentGameTrackIdx];
      _resumeGameOnVisible = Boolean(gameMusicPlaying && track);
      if (track?.playing()) {
        try { track.pause(); } catch { /* ignore */ }
      }

      // * Mute all Howler output (SFX pools included) without changing per-sound user volumes.
      try { Howler.mute(true); } catch { /* ignore */ }
      try {
        _getAudioListener?.()?.setMasterVolume?.(0);
      } catch { /* ignore */ }
      syncBackgroundAudioContext(wasHidden);
      return;
    }

    // * Visible again — restore user mute/volume intent.
    try { Howler.mute(false); } catch { /* ignore */ }
    applyAllVolumes();
    try {
      const listener = _getAudioListener?.();
      // * Mute gate only — synth recipes carry the SFX slider themselves (run-6:
      // * scaling here too applied the slider twice, see audioControls.js).
      listener?.setMasterVolume?.(_isMuted ? 0 : 1);
    } catch { /* ignore */ }
    syncBackgroundAudioContext(wasHidden);

    const menu = currentMenuHowl();
    clearQueuedPauses(menu);
    if (
      _resumeMenuOnVisible
      && _menuMusicShouldPlay
      && !gameMusicPlaying
      && menu
      && devMusicGate
      && !menu.playing()
    ) {
      try {
        startMenuTrack(menu);
      } catch { /* ignore */ }
    }
    _resumeMenuOnVisible = false;

    const activeGameTrack = gameMusicTracks[currentGameTrackIdx];
    clearQueuedPauses(activeGameTrack);
    if (_resumeGameOnVisible && gameMusicPlaying && devMusicGate) {
      if (activeGameTrack && !activeGameTrack.playing() && !hasPendingPlay(activeGameTrack)) {
        try { startGameTrack(activeGameTrack); } catch { /* ignore */ }
      }
    }
    _resumeGameOnVisible = false;
  };

  /** @type {Array<() => void>} */
  const cleanups = [];
  document.addEventListener("visibilitychange", applyTabAudioState);
  cleanups.push(() => document.removeEventListener("visibilitychange", applyTabAudioState));
  // * Desktop (Electron): Alt-Tab / window blur does not always flip document.hidden
  // * (windowed or borderless fullscreen stays visible behind another app). Mute/pause
  // * on focus loss and restore cleanly on focus return without touching user mute.
  if (isDesktopRuntime()) {
    // A renderer can regain or lose DOM focus while its native window disagrees
    // (e.g. F11 transition or background window). Use DOM events only until
    // Electron reports its authoritative native state (push or initial query).
    let nativeFocusSeen = false;
    const bridge = getDesktopBridge();
    const unsubFocus = bridge.onFocusChange((focused) => {
      if (disposed) return;
      nativeFocusSeen = true;
      _windowBlurred = !focused;
      applyTabAudioState();
    });
    if (typeof unsubFocus === "function") cleanups.push(unsubFocus);
    if (typeof bridge.isFocused === "function") {
      Promise.resolve(bridge.isFocused())
        .then((focused) => {
          if (disposed || nativeFocusSeen) return;
          nativeFocusSeen = true;
          _windowBlurred = !focused;
          applyTabAudioState();
        })
        .catch(() => {});
    }
    if (typeof window !== "undefined") {
      const onWindowBlur = () => {
        if (nativeFocusSeen) return;
        _windowBlurred = true;
        applyTabAudioState();
      };
      const onWindowFocus = () => {
        if (nativeFocusSeen) return;
        _windowBlurred = false;
        applyTabAudioState();
      };
      window.addEventListener("blur", onWindowBlur);
      window.addEventListener("focus", onWindowFocus);
      cleanups.push(() => {
        window.removeEventListener("blur", onWindowBlur);
        window.removeEventListener("focus", onWindowFocus);
      });
    }
  }
  _cleanupVisibilityGuard = () => {
    disposed = true;
    for (const fn of cleanups) {
      try { fn(); } catch { /* ignore */ }
    }
  };
  // * Sync once in case we boot while backgrounded (rare).
  applyTabAudioState();
}

// === Volume control ===

function applyAllVolumes() {
  // * Always keep Howler global at 1.0 — music and SFX have independent per-category volumes.
  // * Tab hide uses Howler.mute(true) separately so we don't fight that here.
  Howler.volume(1);

  // * Volume 0 while not the active music context — belt-and-suspenders against HTML5
  // * Howls that keep an element audibly "playing" after stop() in some browsers.
  for (let i = 0; i < menuMusicTracks.length; i += 1) {
    const h = menuMusicTracks[i];
    if (!h) continue;
    const live = _menuMusicShouldPlay && !gameMusicPlaying && i === currentMenuTrackIdx;
    h.volume(_isMuted || !live ? 0 : menuMusicVol());
  }
  for (const t of gameMusicTracks) {
    if (t) t.volume(gameMusicPlaying ? gameMusicVol() : 0);
  }
  for (const stem of [countdown, closeFinish, suddenBreak]) {
    if (stem) stem.sound.volume(finishVolume(stem.gain));
  }
  applySfxVolumes();
  applyAmbienceVolumes();
  if (_tabHidden) {
    try { _getAudioListener?.()?.setMasterVolume?.(0); } catch { /* ignore */ }
  }
}

/**
 * Bulk-restore volumes from saved values (called on boot from localStorage).
 * @param {{ sfx: number, music: number, muted: boolean }} state
 */
export function restoreVolumeState(state) {
  audioStore.getState().setSfxVolume(state.sfx);
  audioStore.getState().setMusicVolume(state.music);
  audioStore.getState().setMuted(state.muted);
}

// === Music ducking ===

/** Pending duck-release timer (null when music is at full level). */
let _duckTimer = null;

function fadeMusic(ms) {
  // Resolve the current track at both ends of a duck. A playlist may have
  // advanced, changed arenas or stopped altogether during an announcement.
  const track = gameMusicPlaying ? gameMusicTracks[currentGameTrackIdx]
    : _menuMusicShouldPlay ? currentMenuHowl() : null;
  function fade(howl, target) {
    if (!howl) return;
    const current = howl.volume();
    howl.fade(current, _isMuted ? 0 : target, ms);
  }
  fade(track, gameMusicPlaying ? gameMusicVol() : menuMusicVol());
  for (const stem of [countdown, closeFinish, suddenBreak]) {
    if (stem?.id != null) fade(stem.sound, finishVolume(stem.gain));
  }
}

function clearDuck() {
  if (_duckTimer) clearTimeout(_duckTimer);
  _duckTimer = null;
  duckUntil = 0;
  duckGain = 1;
}

/** Hold the deepest music dip through the last overlapping cue. */
export function duckMusic(depth = .4, holdMs = 800) {
  if (_isMuted || !Number.isFinite(depth) || !Number.isFinite(holdMs) || holdMs <= 0) return;
  const now = performance.now();
  const target = Math.max(0, Math.min(duckGain, depth));
  if (target < duckGain) {
    duckGain = target;
    fadeMusic(120);
  }
  if (now + holdMs <= duckUntil) return;
  duckUntil = now + holdMs;
  if (_duckTimer) clearTimeout(_duckTimer);
  _duckTimer = setTimeout(() => {
    clearDuck();
    fadeMusic(450);
  }, holdMs);
}

// === Music ===

/**
 * Build the menu Howls. One-track loads keep native loop. Playlists advance on end.
 * @param {(string | string[])[]} urls
 * @param {{ loop: boolean }} opts
 */
function materializeMenuTracks(urls, opts) {
  forEachMenuHowl((h) => {
    try { h.unload(); } catch { /* ignore */ }
  });
  menuMusicTracks = [];
  currentMenuTrackIdx = 0;
  const loop = Boolean(opts.loop);
  menuMusicTracks = urls.map((url, i) => new Howl({
    src: Array.isArray(url) ? url : [url],
    loop,
    volume: _isMuted ? 0 : menuMusicVol(),
    // * Boot only fetches track 0. Later tracks warm after the current one starts.
    preload: i === 0,
    html5: true,
    // * Test / helper tag — Howler stores unknown opts and ignores them.
    menuTrack: true,
    onload: () => {
      const track = menuMusicTracks[i];
      if (
        _menuMusicShouldPlay
        && !gameMusicPlaying
        && devMusicGate
        && i === currentMenuTrackIdx
        && track
        && !track.playing()
      ) {
        if (_tabHidden) {
          _resumeMenuOnVisible = true;
          return;
        }
        track.volume(_isMuted ? 0 : menuMusicVol());
        track.play();
      }
    },
    onplay: () => {
      // * Terminal bleed guard (run-6 + MENU-MUSIC-2C): an HTML5 Howl's play()
      // * promise can resolve AFTER stopMenuMusic() ran (Howler _playLock), or a
      // * stale queued play() can start the non-current playlist track. Kill it
      // * if the menu must be silent OR this Howl is not the live index.
      const track = menuMusicTracks[i];
      if (
        track
        && (!_menuMusicShouldPlay || gameMusicPlaying || i !== currentMenuTrackIdx)
      ) {
        try { track.stop(); } catch { /* ignore */ }
        try { track.volume(0); } catch { /* ignore */ }
      } else if (_tabHidden && track?.playing()) {
        _resumeMenuOnVisible = true;
        try { track.pause(); } catch { /* ignore */ }
      }
    },
    onend: loop
      ? undefined
      : () => {
        if (!_menuMusicShouldPlay || gameMusicPlaying) return;
        advanceMenuTrack();
      },
  }));
  for (const t of menuMusicTracks) wrapMusicElements(t);
}

/**
 * Load one looping menu track (tests + any one-song caller).
 * @param {string | string[]} src URL, or Howler format-fallback array.
 */
export function loadMenuMusic(src) {
  materializeMenuTracks([src], { loop: true });
}

/**
 * Load the menu playlist. First track preloads. The rest load when warmed.
 * A string[] here is a playlist, not a Howler format-fallback list.
 * @param {(string | string[])[]} urls
 */
export function loadMenuPlaylist(urls) {
  materializeMenuTracks(Array.isArray(urls) ? urls.slice() : [], { loop: false });
}

/** @returns {number} */
export function getMenuTrackCount() {
  return menuMusicTracks.length;
}

/** @param {Howl} howl */
function hasPendingPlay(howl) {
  // Howler also locks during canplaythrough, before playing() becomes true.
  const player = /** @type {any} */ (howl);
  if (player._playLock) return true;
  const queue = /** @type {{ event?: string }[] | undefined} */ (player._queue);
  return Array.isArray(queue) && queue.some((task) => task?.event === "play");
}

/** @param {Howl | null | undefined} track */
function startMenuTrack(track) {
  if (!track) return;
  if (menuHowlIsAudible(track)) return;
  // * Howler html5: play() while loading queues a Sound and leaves playing()
  // * false. A second play() without an id then allocates another Sound
  // * (_inactiveSound) — same file, two elements. Do not Howler.play() again
  // * while locked or queued — kick the existing element so a first-click
  // * retry still counts as user-gesture play (MENU-MUSIC-FIRST-1).
  if (hasPendingPlay(track)) {
    kickMenuHtml5Play(track);
    return;
  }
  if (track.state() === "unloaded") track.load();
  track.volume(_isMuted ? 0 : menuMusicVol());
  track.play();
}

function warmNextMenuTrack() {
  if (menuMusicTracks.length < 2) return;
  const next = menuMusicTracks[(currentMenuTrackIdx + 1) % menuMusicTracks.length];
  if (next && next.state() === "unloaded") {
    try { next.load(); } catch { /* ignore */ }
  }
}

function advanceMenuTrack() {
  if (!_menuMusicShouldPlay || gameMusicPlaying) return;
  if (!menuMusicTracks.length) return;
  const prev = currentMenuHowl();
  if (prev) {
    try { prev.stop(); } catch { /* ignore */ }
    try { prev.volume(0); } catch { /* ignore */ }
  }
  currentMenuTrackIdx = (currentMenuTrackIdx + 1) % menuMusicTracks.length;
  if (!_menuMusicShouldPlay || gameMusicPlaying) return;
  if (_tabHidden) {
    _resumeMenuOnVisible = true;
    return;
  }
  startMenuTrack(currentMenuHowl());
  warmNextMenuTrack();
}

/**
 * Register the in-game playlist without fetching. Materializes on first
 * {@link playGameMusic} so menu music keeps the network to itself during boot.
 * @param {(string | string[])[]} urls One entry per track; each entry may be a
 *   format-fallback array (see {@link loadMenuMusic}).
 */
export function setGamePlaylist(urls) {
  pendingGamePlaylistUrls = Array.isArray(urls) ? urls.slice() : [];
  if (gameMusicTracks.length > 0) {
    materializeGamePlaylist(pendingGamePlaylistUrls);
  }
}

/**
 * @param {(string | string[])[]} urls
 */
function materializeGamePlaylist(urls) {
  cancelGameMusicRetry();
  for (const t of gameMusicTracks) {
    try { t.unload(); } catch {}
  }
  gameMusicNames = urls.map(url => String(Array.isArray(url) ? url[0] : url).split(/[?#]/)[0].split("/").pop() || "");
  gameMusicTracks = urls.map((url, i) => new Howl({
    src: Array.isArray(url) ? url : [url],
    volume: gameMusicVol(),
    // * Only the first track preloads when the playlist materializes (enter play).
    // * Later tracks are loaded on demand via ensureTrackLoaded() — Howler never
    // * calls load() itself for preload:false Howls, so .play() on them queues forever.
    preload: i === 0,
    html5: true,
    // Howler can finish HTML playback startup after stopGameMusic() or focus loss.
    // Kill stopped/stale starts immediately; pause when backgrounded so the cursor
    // stays put until focus returns.
    onplay: function onGameTrackPlay() {
      if (!gameMusicPlaying || this !== gameMusicTracks[currentGameTrackIdx]) {
        try { this.stop(); } catch { /* ignore */ }
        try { this.volume(0); } catch { /* ignore */ }
      } else if (_tabHidden && this.playing()) {
        _resumeGameOnVisible = true;
        try { this.pause(); } catch { /* ignore */ }
      }
    },
    onend: function onGameTrackEnd() {
      if (!gameMusicPlaying) return;
      advanceGameTrack();
    },
    onloaderror: function onGameTrackLoadError(_id, err) {
      if (CONFIG.debug.audio) {
        // eslint-disable-next-line no-console
        console.warn("[audioManager] game track load error", { track: i, err });
      }
    },
    onplayerror: function onGameTrackPlayError(_id, err) {
      // Direct Solo links can request music before the browser allows audio.
      // The playlist still owns the bus, so playGameMusic() alone cannot retry.
      if (gameMusicPlaying && this === gameMusicTracks[currentGameTrackIdx]) {
        window.addEventListener("pointerdown", retryGameMusic, true);
        window.addEventListener("keydown", retryGameMusic, true);
      }
      if (CONFIG.debug.audio) {
        // eslint-disable-next-line no-console
        console.warn("[audioManager] game track play error", { track: i, err });
      }
    },
  }));
  for (const t of gameMusicTracks) wrapMusicElements(t);
  currentGameTrackIdx = -1;
  gameMusicPlaying = false;
  pendingGamePlaylistUrls = null;
}

/**
 * Start (or re-assert) menu music. **Does not steal the game bus** — if game music
 * is active, this is a no-op. Callers that mean "back to the menu" must
 * {@link stopGameMusic} first (returnToMenu already does).
 *
 * Why no-op instead of stop-game: late boot-splash / first-gesture hooks
 * (`__cartRaveTryStartMenuMusic`) can fire after Solo has already started the
 * level playlist. Stealing would kill level music; ignoring keeps the level.
 * @param {number} [startIdx] Used only on the first request after a stop.
 * @returns {void}
 */
export function playMenuMusic(startIdx) {
  if (gameMusicPlaying) return;
  // * MENU-MUSIC-2C: freeze the first pick for this menu session. Boot + splash
  // * + first-gesture all call playMenuMusic(random) while the first Howl is
  // * still loading (playing() is false). A later startIdx used to retarget and
  // * queue a second song on top of the first.
  const alreadyRequested = _menuMusicShouldPlay;
  _menuMusicShouldPlay = true;
  if (!menuMusicTracks.length) return;
  // * No-op while any menu track is already audible. This guard must run BEFORE
  // * the startIdx write: currentMenuTrackIdx has to keep pointing at the Howl
  // * that is actually playing.
  if (anyMenuHowlPlaying()) return;
  // * Apply startIdx before the DEV play gate: on DEV the gate blocks autostart
  // * until the first gesture, but the random pick must be remembered so the
  // * first gesture opens with it instead of always menu.opus (track 0).
  if (
    !alreadyRequested
    && Number.isInteger(startIdx)
    && startIdx >= 0
    && startIdx < menuMusicTracks.length
  ) {
    currentMenuTrackIdx = startIdx;
  }
  if (!devMusicGate) return;
  if (_tabHidden) {
    _resumeMenuOnVisible = true;
    return;
  }
  startMenuTrack(currentMenuHowl());
  warmNextMenuTrack();
}

/**
 * Hard-stop menu music and clear every resume/play intent so nothing can revive
 * the menu track while a level is running (HTML5 Howl + late onload / ctx.resume).
 * @returns {void}
 */
export function stopMenuMusic() {
  _menuMusicShouldPlay = false;
  _resumeMenuOnVisible = false;
  forEachMenuHowl((h) => {
    try { h.stop(); } catch { /* ignore */ }
    // * Howler html5:true occasionally leaves an Audio element audible after stop();
    // * volume 0 makes that silent until playMenuMusic restores level.
    try { h.volume(0); } catch { /* ignore */ }
  });
}

/** @returns {void} */
export function playGameMusic() {
  // * Invariant: menu music and game music never play together. Every game-entry
  // * flow is supposed to stop the menu track first, but new flows
  // * (refresh recovery, quickplay hello races, late boot-splash hooks) keep
  // * missing it — enforce it here too.
  stopMenuMusic();
  materializeGamePlaylistIfPending();
  if (!gameMusicTracks.length || gameMusicPlaying) return;
  if (!devMusicGate) return;
  if (currentGameTrackIdx < 0) currentGameTrackIdx = 0;
  gameMusicPlaying = true;
  // * Re-assert menu is dead after flipping the flag (volume apply + stop race).
  stopMenuMusic();
  if (_tabHidden) {
    _resumeGameOnVisible = true;
    return;
  }
  const track = gameMusicTracks[currentGameTrackIdx];
  if (track) track.volume(gameMusicVol());
  startGameTrack(track);
}

/** @returns {void} */
export function stopGameMusic() {
  updateWheelRoll(0);
  cancelGameMusicRetry();
  clearDuck();
  updateFinishMusic(0);
  resetFallAudio();
  for (const t of gameMusicTracks) {
    try { t?.stop(); } catch {}
    try { t?.volume?.(0); } catch {}
  }
  gameMusicPlaying = false;
  // * Restart the playlist from the top next match — never resume on an index
  // * whose track may still be mid-load (or failed to load) from this match.
  currentGameTrackIdx = 0;
}

/** @returns {boolean} True while the in-game playlist owns the music bus. */
export function isGameMusicPlaying() {
  return gameMusicPlaying;
}

// Follow the actual HTML audio clock through pauses, seeks and playlist changes.
export function getRaveMusicFrame() {
  if (_tabHidden || !gameMusicPlaying || gameMusicVol() <= 0) return null;
  const track = gameMusicTracks[currentGameTrackIdx];
  if (!track?.playing()) return null;
  const seconds = track.seek();
  return typeof seconds === "number" ? raveMusicFrame(gameMusicNames[currentGameTrackIdx], seconds) : null;
}

/**
 * Loads (if needed) and plays a game track. preload:false Howls stay "unloaded"
 * until load() is called explicitly — Howler's play() would queue silently forever.
 * @param {Howl | undefined} track
 */
function startGameTrack(track) {
  if (!track) return;
  if (track.state() === "unloaded") track.load();
  wrapMusicElements(track);
  track.play();
}

function cancelGameMusicRetry() {
  if (typeof window === "undefined") return;
  window.removeEventListener("pointerdown", retryGameMusic, true);
  window.removeEventListener("keydown", retryGameMusic, true);
}

function retryGameMusic() {
  if (_tabHidden) return;
  cancelGameMusicRetry();
  const track = gameMusicTracks[currentGameTrackIdx];
  if (gameMusicPlaying && track && !track.playing()) startGameTrack(track);
}

function advanceGameTrack() {
  cancelGameMusicRetry();
  if (!gameMusicTracks.length) return;
  currentGameTrackIdx = (currentGameTrackIdx + 1) % gameMusicTracks.length;
  if (!gameMusicPlaying) return;
  if (_tabHidden) {
    _resumeGameOnVisible = true;
    return;
  }
  gameMusicTracks[currentGameTrackIdx].volume(gameMusicVol());
  startGameTrack(gameMusicTracks[currentGameTrackIdx]);
}

// Open the top octave as the cart gains speed, loads the casters or builds a
// combo. The same filter serves every track. No seeking or gain changes here.
function updateDriveMusic(speed, turn, comboTier) {
  if (!_musicFilter || !musicCtxIsLive(_musicCtx)) return;
  let cutoff = MUSIC_LPF_CUTOFF_OFF;
  if (gameMusicPlaying && comboTier != null && !_tabHidden && !_isMuted && _musicVol
      && playlistGain === 1 && countdown?.id == null) {
    const pace = speed / getEffectiveMaxSpeed();
    const combo = howlerVol(comboTier / CONFIG.combo.maxTier);
    // Quantize changes before scheduling Web Audio automation. A slow release
    // carries the high end through brief losses of wheel contact on a hop.
    const energy = howlerVol(.72 * pace + .16 * turn + .28 * combo);
    cutoff = 10000 + Math.round(energy * 20) * 500;
  }
  if (cutoff === driveCutoff) return;
  const opening = cutoff > driveCutoff;
  driveCutoff = cutoff;
  if (_musicLpActive || _musicLpPulseTimer) return;
  _musicFilter.frequency.setTargetAtTime(cutoff, _musicCtx.currentTime, opening ? .16 : .74);
}

/**
 * Glide the shared music filter's cutoff down (Sudden Death) or back up.
 * Independent of duckMusic — that is a per-announcement volume fade, this is the
 * whole-SD spectral change. No-op when the platform cannot route music into the
 * graph (Apple/WebKit) or the filter was never built.
 * @param {boolean} active
 * @returns {void}
 */
export function setMusicLowPass(active) {
  const on = Boolean(active);
  if (on === _musicLpActive && !_musicLpPulseTimer) return;
  if (_musicLpPulseTimer) {
    clearTimeout(_musicLpPulseTimer);
    _musicLpPulseTimer = null;
  }
  _musicLpActive = on;
  // * Re-bind if Howler closed the stash mid-session (should not happen once
  // * _mobileUnloaded is pinned; still a safe no-op when LPF is unavailable).
  if (!ensureMusicLpGraph() || !_musicFilter || !_musicCtx) return;
  const t = _musicCtx.currentTime;
  _musicFilter.frequency.cancelScheduledValues(t);
  _musicFilter.frequency.setTargetAtTime(
    on ? MUSIC_LPF_CUTOFF_ON : driveCutoff,
    t,
    MUSIC_LPF_RAMP_TC,
  );
}

/**
 * Briefly dips the shared music low-pass filter on a heavy local hit taken,
 * then glides back open. Yields cleanly to Sudden Death's sustained low-pass
 * (`_musicLpActive` always wins if already on or enabled mid-pulse).
 * @param {number} [durationMs] Hold time before gliding cutoff back up.
 * @returns {void}
 */
export function pulseMusicLowPass(durationMs = 180) {
  if (_musicLpActive) return;
  if (!ensureMusicLpGraph() || !_musicFilter || !_musicCtx) return;
  const t = _musicCtx.currentTime;
  _musicFilter.frequency.cancelScheduledValues(t);
  _musicFilter.frequency.setTargetAtTime(MUSIC_LPF_CUTOFF_ON, t, 0.03);
  if (_musicLpPulseTimer) clearTimeout(_musicLpPulseTimer);
  _musicLpPulseTimer = setTimeout(() => {
    _musicLpPulseTimer = null;
    if (_musicLpActive) return;
    if (!ensureMusicLpGraph() || !_musicFilter || !_musicCtx) return;
    const rt = _musicCtx.currentTime;
    _musicFilter.frequency.cancelScheduledValues(rt);
    _musicFilter.frequency.setTargetAtTime(
      driveCutoff,
      rt,
      MUSIC_LPF_RAMP_TC,
    );
  }, Math.max(40, Number(durationMs) || 180));
}

// === Ambience beds (looping arena atmosphere) ===
// Separate registry from sfxRegistry on purpose: beds hold LIVE per-instance fade
// levels (crowd excitement, SD tension) that applySfxVolumes' howl-global
// volume() writes would stomp. WebAudio-buffered (html5:false) so loops are gapless.

/**
 * @typedef {object} AmbienceEntry
 * @property {Howl} howl
 * @property {number} baseVol Authored mix level for this bed (0..1).
 * @property {number} level Live layer level (0..1) — excitement/tension driver.
 * @property {number | null} id Playing sound id, or null when stopped.
 * @property {number} gen Generation token; play/stop bump it to cancel stale async starts.
 */
/** @type {Record<string, AmbienceEntry>} */
const ambienceRegistry = {};

/** Final Howler volume for a bed: category × authored mix × pane tweak × live layer level. */
function ambienceTargetVol(key, entry) {
  if (_isMuted) return 0;
  const perVol = _sfxPerVolumes[key] ?? 1;
  return howlerVol(_sfxVol * entry.baseVol * perVol * entry.level);
}

function applyAmbienceVolumes() {
  for (const [key, entry] of Object.entries(ambienceRegistry)) {
    if (entry.id == null) continue;
    try { entry.howl.volume(ambienceTargetVol(key, entry), entry.id); } catch { /* mid-load */ }
  }
}

/**
 * Register a looping ambience bed. preload:false — beds fetch on first
 * {@link playAmbience} (play entry), never during boot/menu.
 * @param {string} key
 * @param {string} src Opus loop URL.
 * @param {number} [baseVol] Authored mix level (0..1) relative to the SFX category.
 */
export function registerAmbience(key, src, baseVol = 1) {
  if (ambienceRegistry[key]) {
    try { ambienceRegistry[key].howl.unload(); } catch { /* ignore */ }
  }
  ambienceRegistry[key] = {
    howl: new Howl({ src: [src], loop: true, volume: 0, preload: false }),
    baseVol: Math.max(0, Math.min(1, baseVol)),
    level: 1,
    id: null,
    gen: 0,
  };
}

/**
 * Start (or re-level) an ambience bed with a fade-in. Loads on demand.
 * @param {string} key
 * @param {{ fadeMs?: number, level?: number }} [opts] level = initial layer level
 *   (0 = start silent — used for the crowd-hype layer awaiting excitement).
 */
export function playAmbience(key, opts = {}) {
  const entry = ambienceRegistry[key];
  if (!entry) return;
  const fadeMs = Math.max(10, opts.fadeMs ?? 1200);
  entry.gen += 1;
  const gen = entry.gen;
  entry.level = Math.max(0, Math.min(1, opts.level ?? 1));
  const start = () => {
    if (gen !== entry.gen) return; // superseded by a stop/replay while loading
    const target = ambienceTargetVol(key, entry);
    try {
      if (entry.id != null && entry.howl.playing(entry.id)) {
        const vol = entry.howl.volume(entry.id);
        entry.howl.fade(typeof vol === "number" ? vol : 0, target, fadeMs, entry.id);
        return;
      }
      const id = entry.howl.play();
      entry.id = id;
      entry.howl.volume(0, id);
      entry.howl.fade(0, target, fadeMs, id);
    } catch { /* autoplay policy / mid-unload — bed stays silent */ }
  };
  const state = entry.howl.state();
  if (state === "loaded") {
    start();
    return;
  }
  entry.howl.once("load", start);
  if (state === "unloaded") entry.howl.load();
}

/**
 * Glide a playing bed's layer level (0..1). The crowd excitement + SD tension driver.
 * @param {string} key
 * @param {number} level
 * @param {number} [fadeMs]
 */
export function setAmbienceLevel(key, level, fadeMs = 450) {
  const entry = ambienceRegistry[key];
  if (!entry) return;
  entry.level = Math.max(0, Math.min(1, level));
  if (entry.id == null) return;
  try {
    const vol = entry.howl.volume(entry.id);
    const currentVol = typeof vol === "number" ? vol : 0;
    const targetVol = ambienceTargetVol(key, entry);
    if (Math.abs(currentVol - targetVol) < 0.001) return;
    entry.howl.fade(
      currentVol,
      targetVol,
      Math.max(10, fadeMs),
      entry.id,
    );
  } catch { /* mid-load */ }
}

/**
 * Fade a bed to silence and stop it. Safe to call when already stopped.
 * @param {string} key
 * @param {number} [fadeMs]
 */
export function stopAmbience(key, fadeMs = 600) {
  const entry = ambienceRegistry[key];
  if (!entry) return;
  entry.gen += 1; // cancels any pending load→start
  const id = entry.id;
  entry.id = null;
  if (id == null) return;
  const h = entry.howl;
  try {
    const vol = h.volume(id);
    const currentVol = typeof vol === "number" ? vol : 0;
    if (currentVol <= 0) {
      h.stop(id);
      return;
    }
    const dur = Math.max(10, fadeMs);
    let stopped = false;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let timer = null;
    const finish = () => {
      if (stopped) return;
      stopped = true;
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
      try { h.stop(id); } catch { /* already gone */ }
    };
    timer = setTimeout(finish, dur + 40);
    try { h.off?.("fade", undefined, id); } catch { /* ignore */ }
    h.once("fade", finish, id);
    h.fade(currentVol, 0, dur, id);
  } catch {
    try { h.stop(id); } catch { /* already gone */ }
  }
}

/**
 * Stop every playing ambience bed (menu return, arena swap).
 * @param {number} [fadeMs]
 */
export function stopAllAmbience(fadeMs = 600) {
  for (const key of Object.keys(ambienceRegistry)) stopAmbience(key, fadeMs);
}

// === SFX (file-based, pooled via Howler) ===

/**
 * Register a pooled SFX sound (e.g. cart-crash, future sounds).
 * @param {string} key Unique identifier
 * @param {string | string[]} src URL(s) to the audio file — pass [ogg, mp3] so
 *   Safari (no Ogg Vorbis support) falls back to the mp3 encode.
 * @param {{ pool?: number, sprite?: Record<string, [number, number]>, loop?: boolean, rate?: number, preload?: boolean }} [options]
 */
/**
 * Whether a file-based SFX is registered under `key` (e.g. optional drop-in
 * assets that replace a procedural synth fallback when present).
 * @param {string} key
 * @returns {boolean}
 */
export function hasSfx(key) {
  return Boolean(sfxRegistry[key]);
}

/**
 * Read-only audio state for the diag "audio" probe — enough to answer "why was
 * that sound silent" from an F8 bundle: a suspended AudioContext, mute, a slider
 * at zero, or a drop-in asset that never registered.
 * @returns {Record<string, unknown>}
 */
export function getAudioDebugState() {
  return {
    ctxState: Howler.ctx?.state ?? null,
    muted: _isMuted,
    musicVol: Math.round(_musicVol * 1000) / 1000,
    sfxVol: Math.round(_sfxVol * 1000) / 1000,
    voiceVol: Math.round(_voiceVol * 1000) / 1000,
    gameMusicPlaying: isGameMusicPlaying(),
    menuTrackIdx: currentMenuTrackIdx,
    menuShouldPlay: _menuMusicShouldPlay,
    registeredSfxCount: Object.keys(sfxRegistry).length,
    waterSplashRegistered: Boolean(sfxRegistry.waterSplash),
    // * SD-MUSIC-LPF-1 / music-silence forensics: closed musicCtx + wrapped>0
    // * is the permanent-silence path (createMediaElementSource on a dead graph).
    musicLpSupported: _musicLpSupported,
    musicLpActive: _musicLpActive,
    musicCtxState: _musicCtx?.state ?? null,
    musicWrappedCount: _wrappedMusicElements.size,
    howlerMobileUnloaded: Boolean(Howler._mobileUnloaded),
  };
}

export function registerSfx(key, src, options = {}) {
  if (key === "cartRoll") {
    wheelId = null;
    wheelStep = -1;
  }
  if (sfxRegistry[key]) {
    try { sfxRegistry[key].unload(); } catch {}
  }
  const perVol = _sfxPerVolumes[key] ?? _DEFAULT_SFX_VOLUMES[key] ?? 1;
  // * VOICE-BUS-1: announcer_* takes construct at the VOICE category volume, all
  // * other SFX (countdown, kill confirm, crash/boost/hop) at the SFX category.
  const base = key.startsWith("announcer_") ? _voiceVol : _sfxVol;
  const levels = new Map();
  sfxRegistry[key] = new Howl({
    onstop: id => levels.delete(id),
    onend: id => { if (!options.loop) levels.delete(id); },
    src: Array.isArray(src) ? src : [src],
    // * Constructor, not the setter: Howler validates neither, but only the setter can be
    // * silently refused later — a poisoned >1 here survives into every Sound this Howl
    // * creates. Clamp on the way in.
    volume: _isMuted ? 0 : howlerVol(base * perVol),
    pool: options.pool ?? 4,
    sprite: options.sprite,
    loop: Boolean(options.loop),
    rate: options.rate,
    preload: options.preload !== false,
  });
  voiceLevels.set(sfxRegistry[key], levels);
  if (key === "floor") floorHit = null;
  recentSounds.delete(key);
}

// A handful of rapid, identical one-shots can sound like a skipping record.
// Use a small fixed pitch cycle without consuming the game's random stream.
const varyRepeats = new Set(["cartHop", "cartLand", "basketLight", "basketHeavy", "grocerySpill"]);
const rates = [1, .973, 1.022, .988, 1.031];
const recentSounds = new Map();
let floorHit = null;

/**
 * Play a registered SFX.
 * @param {string} key Registry key
 * @param {string} [sprite] Sprite name (if using spritesheet)
 * @param {{ rate?: number, volume?: number }} [options] Per-play overrides
 *   (rate = playback speed / pitch; volume = 0..1 attenuation relative to the
 *   sound's registered volume — used for remote-cart FX).
 * @returns {number | null} Sound ID for further control, or null
 */
export function playSfx(key, sprite, options = {}) {
  const sound = sfxRegistry[key];
  if (!sound || _isMuted || _tabHidden) return null;
  try {
    // * preload:false Howls stay "unloaded" until load() — same trap as game music.
    // * Howler still returns a sound id when play() queues during load, so callers
    // * (announcer interrupt tracking) can stop/fade the instance.
    // Ambient room passes like cartReturn fire automatically without a click;
    // never queue them while loading or suspended, or Howler will burst after exit.
    if (key === "cartReturn") {
      if (sound.state() === "unloaded") {
        sound.load();
        return null;
      }
      if (sound.state() !== "loaded") return null;
      if (Howler.ctx && Howler.ctx.state !== "running") return null;
    }
    if (sound.state() === "unloaded") sound.load();
    // All four carts can hit the floor on the same tick. Use one thud at the
    // strongest level, without folding in wheel landings or cart-on-cart hits.
    const now = performance.now();
    if (key === "floor" && floorHit && now - floorHit.at < 32 && sound.playing(floorHit.id)) {
      if ((options.volume ?? 1) > floorHit.level) {
        floorHit.level = options.volume ?? 1;
        setVoiceLevel(sound, floorHit.id, floorHit.level);
      }
      return floorHit.id;
    }
    const id = sprite ? sound.play(sprite) : sound.play();
    if (id == null) return null;
    if (key === "floor") floorHit = { at: now, id, level: options.volume ?? 1 };
    if (options.rate != null) {
      sound.rate(options.rate, id);
    } else if (varyRepeats.has(key)) {
      const last = recentSounds.get(key);
      const index = last && now - last.at < 1400 ? (last.index + 1) % rates.length : 0;
      recentSounds.set(key, { at: now, index });
      if (index) sound.rate(rates[index], id);
    }
    if (options.volume != null) setVoiceLevel(sound, id, options.volume);
    return id;
  } catch {
    return null;
  }
}

let wheelId = null;
let wheelStep = -1;
let wheelTurn = 0;
const wheelGain = step => Math.min(1, .054 * step * (1 + .05 * wheelTurn));

function stopWheelRoll() {
  if (wheelId != null) fadeOutSfx("cartRoll", wheelId, 32);
  wheelId = null;
  wheelStep = -1;
}

// One local loop. Quantize the rate so Howler doesn't restart its loop timer
// for every tiny change in velocity. The sample already has a crossfaded seam.
// turnLoad is grounded speed × absolute yaw rate (m/s²). A null tier means
// no local driver, including the countdown, spectator view and round teardown.
export function updateWheelRoll(speed, turnLoad = 0, comboTier = null) {
  const turn = howlerVol((turnLoad - 8) / (CONFIG.driving.maxLateralDecel - 8));
  updateDriveMusic(speed, turn, comboTier);
  const key = "cartRoll";
  const sound = sfxRegistry[key];
  if (!sound) return;
  if (!(speed > (wheelId == null ? 1.3 : .7)) || _tabHidden || _isMuted || !_sfxVol) {
    stopWheelRoll();
    return;
  }
  if (sound.state() !== "loaded") return;
  const step = Math.min(36, Math.ceil(speed));
  const turnStep = Math.round(4 * turn);
  if (step === wheelStep && turnStep === wheelTurn) return;
  wheelTurn = turnStep;
  const rate = .62 + .029 * step + .016 * wheelTurn;
  const volume = wheelGain(step);
  if (wheelId == null) {
    wheelId = playSfx(key, undefined, { rate, volume });
    if (wheelId == null) return;
  } else {
    sound.rate(rate, wheelId);
    sound.volume(sound.volume() * volume, wheelId);
  }
  wheelStep = step;
}

let windId = null;
let fallAudioActive = false;
let descending = false;
let awaitingReturn = false;

function stopWind() {
  if (windId != null) fadeOutSfx("canyonFall", windId, 35);
  windId = null;
}

export function resetFallAudio() {
  if (fallAudioActive) stopAllSfx("canyonFall");
  fallAudioActive = false;
  windId = null;
  descending = awaitingReturn = false;
}

// Only the local chase camera owns wind. Deeper arenas give the wind more
// time to build. The original take spans a 61 m fall in about 2.4 seconds.
export function updateFallAudio(follow, dead, deathY) {
  if (!follow || !Number.isFinite(deathY)) {
    resetFallAudio();
    return;
  }
  if (dead) {
    stopWind();
    return;
  }
  if (!follow.falling || !follow.fall) {
    stopWind();
    if (awaitingReturn) playSfx("respawn");
    descending = awaitingReturn = false;
    return;
  }
  const span = follow.fall.floorY - deathY;
  const left = follow.playerPosition.y - deathY;
  if (left < Math.max(1.5, span * .065)) {
    stopWind();
    return;
  }
  if (descending || awaitingReturn || !(span > 0) || !Number.isFinite(left) || sfxRegistry.canyonFall?.state() !== "loaded") return;
  fallAudioActive = true;
  descending = true;
  const depth = Math.min(1, Math.sqrt(span / 61));
  windId = playSfx("canyonFall", "wind", {
    rate: Math.min(2.3, 1.08 / depth), volume: depth,
  });
  if (windId != null && gameMusicPlaying && !_duckTimer && _sfxVol > 0) {
    duckMusic(1 - depth * .58, Math.round(2250 * depth));
  }
}

/**
 * Scrap heap already contains the impact and explosion. Short falls can skip
 * the wind entirely, so arm the return from the confirmed local death.
 * @returns {number | null} Sound ID for the destruction sound
 */
export function playCartDeath() {
  // Host and guest already call this once for their own confirmed death.
  stopWind();
  awaitingReturn = true;
  return playSfx("death", undefined, { volume: .967 });
}

/**
 * ZAN-BOLLARD-PT-1 diag (?diag only — no-op cost otherwise): live state of an SFX
 * key at the moment a play is attempted — howl load state, applied volume, and the
 * Howler/context global gates. If a play returns an id but produces no sound, these
 * fields say whether the sample loaded, whether Howler thinks it is running, and
 * what the context state is.
 * @param {string} key Registry key.
 * @returns {{ howlState: string | null, howlVolume: number | null, howlerState: string | null, ctxState: string | null }}
 */
export function getSfxPlayDiagnostics(key) {
  const sound = sfxRegistry[key];
  return {
    howlState: sound?.state?.() ?? null,
    howlVolume: typeof sound?.volume === "function" ? sound.volume() : null,
    howlerState: Howler.state ?? null,
    ctxState: Howler?.ctx?.state ?? null,
  };
}

/**
 * Wait until a Howl is loaded (or fails). Kicks load() when still unloaded.
 * @param {import("howler").Howl} sound
 * @returns {Promise<boolean>}
 */
function waitHowlLoaded(sound) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    try {
      if (sound.state() === "loaded") {
        finish(true);
        return;
      }
      // * Howler: once('load'|'loaderror') — works whether load is already in flight
      // * (idle warm) or we kick it here.
      if (typeof sound.once === "function") {
        sound.once("load", () => finish(true));
        sound.once("loaderror", () => finish(false));
      }
      if (sound.state() === "unloaded") sound.load();
      // * Sync loaders (tests / already-buffered) may flip state before once attaches
      // * after a prior load() — re-check.
      if (sound.state() === "loaded") {
        finish(true);
        return;
      }
      // * No once API and still not loaded — best-effort kick only.
      if (typeof sound.once !== "function") {
        finish(sound.state() === "loaded");
      }
    } catch {
      finish(false);
    }
  });
}

/**
 * Fetch + decode a list of Howls, resolving when all are loaded or `maxWaitMs` elapses.
 * @param {import("howler").Howl[]} howls
 * @param {{ maxWaitMs?: number }} [opts]
 * @returns {Promise<{ loaded: number, total: number, timedOut: boolean }>}
 */
function prefetchHowlsAsync(howls, opts = {}) {
  const maxWaitMs = typeof opts.maxWaitMs === "number" ? opts.maxWaitMs : 8000;
  const list = howls.filter(Boolean);
  const total = list.length;
  if (total === 0) {
    return Promise.resolve({ loaded: 0, total: 0, timedOut: false });
  }

  const allLoaded = Promise.all(list.map((sound) => waitHowlLoaded(sound))).then(
    (results) => results.filter(Boolean).length,
  );

  const timeout = new Promise((resolve) => {
    const ms = Math.max(0, maxWaitMs);
    if (ms === 0) {
      resolve("timeout");
      return;
    }
    setTimeout(() => resolve("timeout"), ms);
  });

  return Promise.race([
    allLoaded.then((loaded) => ({ loaded, total, timedOut: false })),
    timeout.then(() => {
      // * Recount loaded at timeout — partial warm is still a win.
      let loaded = 0;
      for (const sound of list) {
        try {
          if (sound.state() === "loaded") loaded += 1;
        } catch { /* ignore */ }
      }
      return { loaded, total, timedOut: loaded < total };
    }),
  ]);
}

/**
 * Starts background fetch/decode for registered SFX whose keys share a prefix.
 * Used to warm the announcer voice pack during menu idle without blocking boot.
 * Fire-and-forget — does not wait for decode. Prefer {@link prefetchSfxByPrefixAsync}
 * under the play-entry loading overlay so first-decode does not land mid-round.
 * @param {string} prefix Registry key prefix (e.g. `"announcer_"`).
 */
export function prefetchSfxByPrefix(prefix) {
  for (const [key, sound] of Object.entries(sfxRegistry)) {
    if (!key.startsWith(prefix)) continue;
    try {
      if (sound.state() === "unloaded") sound.load();
    } catch { /* mid-unload */ }
  }
}

/**
 * Fetch + decode every registered SFX under `prefix`, resolving when all are loaded
 * or `maxWaitMs` elapses. Run-7 2e: fire-and-forget prefetch left Howler decode to
 * complete mid-round as 600–2000ms host resume freezes (cap-23: send gaps 2047/814/640
 * after first callouts). Awaiting this during play-entry warmup keeps those stalls
 * behind the loading overlay.
 *
 * @param {string} prefix Registry key prefix (e.g. `"announcer_"`).
 * @param {{ maxWaitMs?: number }} [opts] Cap wait so a hung fetch cannot block play forever.
 * @returns {Promise<{ loaded: number, total: number, timedOut: boolean }>}
 */
export function prefetchSfxByPrefixAsync(prefix, opts = {}) {
  const entries = Object.entries(sfxRegistry).filter(([key]) => key.startsWith(prefix));
  return prefetchHowlsAsync(
    entries.map(([, sound]) => sound),
    opts,
  );
}

/**
 * Fetch + decode specific SFX keys (e.g. countdown_3…go). Missing keys are skipped.
 * @param {string[]} keys
 * @param {{ maxWaitMs?: number }} [opts]
 * @returns {Promise<{ loaded: number, total: number, timedOut: boolean }>}
 */
export function prefetchSfxKeysAsync(keys, opts = {}) {
  const list = (Array.isArray(keys) ? keys : [])
    .map((k) => sfxRegistry[k])
    .filter(Boolean);
  return prefetchHowlsAsync(list, opts);
}

/**
 * Build Howls for {@link setGamePlaylist} without starting playback. Safe to call
 * repeatedly; no-ops when already materialized.
 * @returns {void}
 */
export function materializeGamePlaylistIfPending() {
  if (pendingGamePlaylistUrls?.length && gameMusicTracks.length === 0) {
    materializeGamePlaylist(pendingGamePlaylistUrls);
  }
}

/** @returns {boolean} True when game-track Howls exist (warm or prior play). */
export function hasMaterializedGamePlaylist() {
  return gameMusicTracks.length > 0;
}

/**
 * Fetch + decode the opening game track so first play at countdown is not a
 * main-thread decode hitch. Call after {@link setGamePlaylist} (+ materialize).
 * @param {{ maxWaitMs?: number }} [opts]
 * @returns {Promise<{ loaded: number, total: number, timedOut: boolean }>}
 */
export function prefetchGameMusicAsync(opts = {}) {
  materializeGamePlaylistIfPending();
  // * Track 0 preloads when materializing; later tracks stay on-demand.
  const track = gameMusicTracks[0];
  return prefetchHowlsAsync(track ? [track] : [], opts);
}

/**
 * Fetch + decode ambience beds by registry key without starting playback.
 * Cap-54: MP hides the menu + starts beds at the same frame as countdown — first
 * WebAudio decode of classic_crowd_bed (~85–290KB opus) landed as a ~1.3s host LT.
 * @param {string[]} keys
 * @param {{ maxWaitMs?: number }} [opts]
 * @returns {Promise<{ loaded: number, total: number, timedOut: boolean }>}
 */
export function prefetchAmbienceAsync(keys, opts = {}) {
  const list = (Array.isArray(keys) ? keys : [])
    .map((k) => ambienceRegistry[k]?.howl)
    .filter(Boolean);
  return prefetchHowlsAsync(list, opts);
}

/**
 * Play a randomized cart-crash SFX. Each crash receives a unique playback rate so rapid
 * collisions don't sound identical, and its volume scales with hit intensity so a love-tap
 * reads as a light tick while a full-speed / boost ram reads as a slam (boost rams also drop
 * the base rate for a beefier hit). Previously every collision played at flat full volume.
 * @param {number} [intensity] Normalized hit intensity (~0.05 tap → ~1.0+ slam).
 * @param {{ isBoosting?: boolean, onSurge?: () => void }} [opts]
 * @returns {number | null} Sound ID
 */
export function playCartCrash(intensity = 1, opts = {}) {
  const strength = Math.min(1, Math.max(0, (intensity ?? 1) / 1.2));
  const rate = 1.18 - .43 * strength + (Math.random() - .5) * .12;
  const floor = CONFIG.ramming?.fx?.crashVolumeFloor ?? .35;
  const volume = floor + (1 - floor) * strength;
  // * HIT-SFX-VAR-1 — random selection from 3 crash variants.
  const keys = ["cartCrash", "cartCrash2", "cartCrash3"];
  const key = keys[Math.floor(Math.random() * keys.length)];
  const id = playSfx(key, undefined, { rate, volume });
  // The render pass can reject or merge this contact. Only lower its own voice
  // when the matching accent actually starts.
  if (id != null) {
    const sound = sfxRegistry[key];
    opts.onSurge = () => setVoiceLevel(sound, id, volume * .14);
  }
  return id;
}

function usePowerSurge(kind) {
  return (kind === "heavy" || kind === "nitro") && sfxRegistry.powerSurge?.state() === "loaded";
}

// Don't queue a late rise or impact if the sample is still loading.
export function playRamRise(rate) {
  if (sfxRegistry.powerSurge?.state() !== "loaded") return null;
  return playSfx("powerSurge", "rise", { rate });
}

let surgeTake = 0;
export function playRamSurge(kind, strength) {
  if (!usePowerSurge(kind) || getSfxPerVolume("powerSurge") <= 0) return false;
  const force = howlerVol(strength);
  // Vary the impact tail by just over 1% without moving the contact onset.
  const variation = (rates[surgeTake] - 1) * .4;
  const id = playSfx("powerSurge", "hit", {
    volume: .82 * (.55 + .45 * force),
    rate: (kind === "nitro" ? 1.075 : 1.04) - .08 * force + variation,
  });
  if (id == null) return false;
  surgeTake = (surgeTake + 1) % rates.length;
  // An announcement or KO already has priority over the short music dip.
  if (gameMusicPlaying && !_duckTimer && _sfxVol > 0) {
    duckMusic(.62 - .30 * force, 100 + 65 * force);
  }
  return true;
}

/**
 * * Play a quiet contact tap for an unqualified cart-cart touch (AUDIO-RAM-IMPACT-1).
 * * Sub-threshold bumps previously produced no sound at all — the crash sat behind the scoring
 * * gate. Taps reuse the crash pool at low volume with a lighter (higher) rate so a bump reads
 * * as plastic-on-plastic, not a mini-slam. @param {number} [speed01] Closing speed normalized
 * * against CONFIG.ramming.minSpeed (0..1). @returns {number | null} Sound ID
 */
export function playContactTap(speed01 = 0.5) {
  const keys = ["cartCrash", "cartCrash2", "cartCrash3"];
  const key = keys[Math.floor(Math.random() * keys.length)];
  const volume = Math.min(.24, Math.max(.08, .08 + .16 * speed01));
  return playSfx(key, undefined, { rate: 1.35 + Math.random() * .20, volume });
}

export function setSfxRate(key, id, rate) {
  if (id != null && Number.isFinite(rate) && rate > 0) sfxRegistry[key]?.rate(rate, id);
}

/**
 * Stop a specific playing instance of a registered SFX by its sound ID.
 * Used to cut the charge-up loop when an Auto-Charge Boost releases early or is interrupted.
 * @param {string} key Registry key
 * @param {number | null | undefined} id Sound ID returned by playSfx
 */
export function stopSfx(key, id) {
  if (id == null) return;
  const sound = sfxRegistry[key];
  if (!sound) return;
  try {
    sound.stop(id);
  } catch {
    // Sound may have already ended or been unloaded.
  }
}

/**
 * Stop every playing instance of a registered SFX key (Howler stop-all for that Howl).
 * Use when a loop id may have been orphaned (e.g. rematchResetWorld nulls chargeUpSfxId
 * without stopping the Howler instance).
 * @param {string} key Registry key
 */
export function stopAllSfx(key) {
  if (key === "cartRoll") {
    wheelId = null;
    wheelStep = -1;
  }
  const sound = sfxRegistry[key];
  if (!sound) return;
  try {
    sound.stop();
  } catch {
    // Sound may have already ended or been unloaded.
  }
}

/**
 * Fade a specific playing instance to silence, then stop it. Preferred over stopSfx
 * for interrupting announcer voice lines — a hard cut on a reverby take clicks.
 * @param {string} key Registry key
 * @param {number | null | undefined} id Sound ID returned by playSfx
 * @param {number} [ms] Fade length
 */
export function fadeOutSfx(key, id, ms = 90) {
  if (id == null) return;
  const sound = sfxRegistry[key];
  if (!sound) return;
  // Do not schedule a fade on an already-ended Howler voice; recycling that
  // Sound instance on the next play() would otherwise zero its _volume.
  if (typeof sound.playing === "function" && !sound.playing(id)) {
    if (typeof sound.state === "function" && sound.state() !== "loaded") {
      try { sound.stop(id); } catch { /* already gone */ }
    }
    return;
  }
  try {
    const vol = sound.volume(id);
    const currentVol = typeof vol === "number" ? vol : sound.volume();
    const currentNum = typeof currentVol === "number" ? currentVol : 0;
    if (currentNum <= 0) {
      sound.stop(id);
      return;
    }
    const dur = Math.max(10, ms);
    let stopped = false;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let timer = null;
    const finish = () => {
      if (stopped) return;
      stopped = true;
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
      try { sound.stop(id); } catch { /* already gone */ }
    };
    timer = setTimeout(finish, dur + 40);
    try { sound.off?.("fade", undefined, id); } catch { /* ignore */ }
    sound.once("fade", finish, id);
    sound.fade(currentNum, 0, dur, id);
  } catch {
    try { sound.stop(id); } catch { /* already gone */ }
  }
}

/**
 * Real clip length of a loaded SFX in milliseconds, or null when unknown/not loaded.
 * The announcer uses this to reserve its channel for the actual recorded take instead
 * of the sting-era duration estimates in the event table.
 * @param {string} key Registry key
 * @returns {number | null}
 */
export function getSfxDurationMs(key) {
  const sound = sfxRegistry[key];
  if (!sound || sound.state() !== "loaded") return null;
  const seconds = sound.duration();
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

// === Per-SFX volume (dev-only: Tweakpane tuning) ===

/**
 * Returns the list of registered SFX keys so the dev pane can build sliders.
 * @returns {string[]}
 */
export function getSfxKeys() {
  return [...Object.keys(sfxRegistry), ...Object.keys(ambienceRegistry)];
}

/**
 * Gets the per-SFX volume multiplier (default 1.0 if never set).
 * @param {string} key
 * @returns {number}
 */
export function getSfxPerVolume(key) {
  return _sfxPerVolumes[key] ?? _DEFAULT_SFX_VOLUMES[key] ?? 1;
}

/**
 * Sets the per-SFX volume multiplier and re-applies volumes immediately.
 * @param {string} key
 * @param {number} vol 0–2+ range (1 = no change, 0.5 = half, 2 = double)
 */
export function setSfxPerVolume(key, vol) {
  if (!Number.isFinite(vol)) return;
  _sfxPerVolumes[key] = Math.max(0, Math.min(5, vol));
  applySfxVolumes();
  applyAmbienceVolumes();
  if (_tabHidden) {
    try { _getAudioListener?.()?.setMasterVolume?.(0); } catch { /* ignore */ }
  }
}

/**
 * Returns a shallow copy of the default per-SFX volume multipliers.
 * @returns {Record<string, number>}
 */
export function getDefaultSfxVolumes() {
  return { ..._DEFAULT_SFX_VOLUMES };
}
