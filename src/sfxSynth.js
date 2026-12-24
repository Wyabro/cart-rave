// sfxSynth.js — procedural sting synthesizer (match stings, timer ticks, challenge sparkles).
// Companion to audioSetup.js: same fire-and-forget oscillator idiom, no sample dependencies.

// === Module state (mirrors the leaderHum pattern: init once, play from anywhere) ===

/** @type {THREE.AudioListener | null} */
let _audioListener = null;
/** @type {(() => number) | null} */
let _getSfxVolume = null;
/** @type {(() => boolean) | null} */
let _getIsMuted = null;

/**
 * Fire-and-forget procedural tone with auto-cleanup.
 * Adapted from audioSetup.js spawnTone with an optional attack time for slow swells.
 *
 * @param {AudioContext} ctx
 * @param {AudioNode} destination
 * @param {OscillatorType} type
 * @param {number} startFreq
 * @param {number} endFreq
 * @param {number} duration
 * @param {number} peakGain
 * @param {number} startTime
 * @param {number} [attack] Seconds to ramp from silence to peak (default 0.01).
 */
function spawnTone(ctx, destination, type, startFreq, endFreq, duration, peakGain, startTime, attack = 0.01) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, startTime);
  if (endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(0.0001, endFreq), startTime + duration);
  }
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peakGain), startTime + Math.min(attack, duration));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.05);
  osc.onended = () => {
    try { osc.disconnect(); } catch {}
    try { gain.disconnect(); } catch {}
  };
}

/** @type {AudioBuffer | null} */
let _noiseBuffer = null;

/**
 * Fire-and-forget filtered white-noise burst with auto-cleanup — the water/whoosh
 * counterpart to spawnTone. A shared 1s noise buffer is lazily built per context.
 *
 * @param {AudioContext} ctx
 * @param {AudioNode} destination
 * @param {"bandpass" | "lowpass" | "highpass"} filterType
 * @param {number} startFreq Filter frequency at start.
 * @param {number} endFreq Filter frequency at end (exponential sweep).
 * @param {number} duration
 * @param {number} peakGain
 * @param {number} startTime
 * @param {number} [attack] Seconds to ramp from silence to peak (default 0.01).
 * @param {number} [q] Filter Q (default 0.9 — broad, watery).
 */
function spawnNoise(ctx, destination, filterType, startFreq, endFreq, duration, peakGain, startTime, attack = 0.01, q = 0.9) {
  if (!_noiseBuffer || _noiseBuffer.sampleRate !== ctx.sampleRate) {
    const len = Math.floor(ctx.sampleRate);
    _noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = _noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = _noiseBuffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(startFreq, startTime);
  if (endFreq !== startFreq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), startTime + duration);
  }
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peakGain), startTime + Math.min(attack, duration));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  src.start(startTime);
  src.stop(startTime + duration + 0.05);
  src.onended = () => {
    try { src.disconnect(); } catch {}
    try { filter.disconnect(); } catch {}
    try { gain.disconnect(); } catch {}
  };
}

/**
 * Guard shared by every play function: resolves the audio context and effective
 * SFX volume, or null when playback must silently no-op (not initialized, muted,
 * volume zero, or the AudioContext isn't running yet).
 *
 * @returns {{ ctx: AudioContext, dest: AudioNode, vol: number, now: number } | null}
 */
function resolvePlayback() {
  if (!_audioListener || !_getSfxVolume || !_getIsMuted) return null;
  if (_getIsMuted()) return null;
  const vol = _getSfxVolume();
  if (vol <= 0) return null;
  const ctx = _audioListener.context;
  if (ctx.state !== "running") return null;
  return { ctx, dest: _audioListener.gain, vol, now: ctx.currentTime };
}

/**
 * Initializes the sting synthesizer. Safe to call once from main.
 *
 * @param {THREE.AudioListener} audioListener Three.js audio listener on the camera.
 * @param {{
 *   getSfxVolume: () => number,
 *   getIsMuted: () => boolean,
 * }} deps
 */
export function initSfxSynth(audioListener, deps) {
  _audioListener = audioListener;
  _getSfxVolume = deps.getSfxVolume;
  _getIsMuted = deps.getIsMuted;
}

// Four lift accents and a rising chord, driven by the winner camera clock.
const PODIUM_HZ = [146.83, 220, 293.66, 440, 196, 293.66, 392, 493.88, 587.33, 783.99, 987.77, 1174.66];
export function playPodiumNote(index) {
  const audio = resolvePlayback();
  const hz = PODIUM_HZ[index];
  if (!audio || !hz) return;
  const { ctx, dest, now, vol } = audio;
  const lift = index < 4;
  if (lift || index === 4) {
    spawnTone(ctx, dest, "sine", 135, 42, .32, .17 * vol, now, .005);
    spawnNoise(ctx, dest, "lowpass", 2200, 380, .26, .06 * vol, now);
  }
  spawnTone(ctx, dest, "sine", hz, hz, lift ? .62 : 1.6, (lift ? .10 : .062) * vol, now);
  spawnTone(ctx, dest, "sine", hz * 2.01, hz * 2, .38, .024 * vol, now);
}

// Separate cues so skipping the shot during the wind-up cancels the punchline.
export function playPodiumCannon(pop) {
  const audio = resolvePlayback();
  if (!audio) return;
  const { ctx, dest, now, vol } = audio;
  if (pop) {
    spawnNoise(ctx, dest, "bandpass", 3200, 420, .32, .29 * vol, now);
    spawnTone(ctx, dest, "triangle", 295, 63, .19, .15 * vol, now, .003);
  } else {
    spawnTone(ctx, dest, "triangle", 190, 630, .43, .065 * vol, now);
    for (let i = 0; i < 5; i++) {
      spawnNoise(ctx, dest, "highpass", 1800, 3400, .045, .07 * vol, now + i * .082);
    }
  }
}

// Short accents over the normal crash and kill-confirm samples.
export function playImpactAccent(kind, strength) {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const g = vol * strength;
  const ko = kind === "single" || kind === "chain" || kind === "receipt";
  spawnTone(ctx, dest, "sine", 146, ko ? 43 : 56, ko ? .58 : .31, .35 * g, now, .003);
  if (kind === "receipt") {
    // Scanner chirp, register bell and a rising major chord.
    spawnTone(ctx, dest, "triangle", 1046, 1046, .14, .12 * g, now + .03);
    [784, 988, 1175, 1568, 1976].forEach((f, i) =>
      spawnTone(ctx, dest, "sine", f, f, 1.35, .09 * g, now + .12 + i * .084));
  } else if (kind === "nitro" || kind === "chain") {
    spawnTone(ctx, dest, "sawtooth", 750, 96, .16, .056 * g, now, .002);
    const notes = ko ? [659, 988, 1318, 1975] : [782, 1564];
    notes.forEach((f, i) =>
      spawnTone(ctx, dest, "sine", f, f, ko ? .68 : .26, .08 * g, now + i * (ko ? .055 : .012)));
  } else {
    for (let i = 0; i < (ko ? 5 : 3); i++) {
      const f = 1330 + (i * 1643) % 2100;
      spawnTone(ctx, dest, "triangle", f, f * .87, .16, .046 * g, now + .024 + i * .041, .002);
    }
  }
}

/**
 * Bright two-note arcade "hit confirm" (~120ms): rising triangle pair with a
 * quiet square layer one octave down for body.
 */
export function playKillConfirm() {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  // * Run-5: "kill confirm could use a subtle sound effect" — it HAD one, but 0.16×vol
  // * disappeared under music/crowd at real-world SFX sliders (~0.2). Louder and cleaner:
  // * gain up ~2×, square body dropped (it read as fizz, not punch at low volume).
  const g = 0.3 * vol;
  // * Lead: triangle sweep up, then a higher confirm blip overlapping its tail.
  spawnTone(ctx, dest, "triangle", 880, 1175, 0.06, g, now);
  spawnTone(ctx, dest, "triangle", 1320, 1320, 0.07, g, now + 0.055);
}

/** Mechanical checkout bell with a bright strike and a longer metallic ring. */
export function playBoostBleed() {
  const playback = resolvePlayback();
  if (!playback) return;
  const { ctx, dest, vol, now } = playback;
  spawnNoise(ctx, dest, "bandpass", 900, 260, .18, .12 * vol, now);
}

export function playCheckoutBell(count = 0) {
  const playback = resolvePlayback();
  if (!playback) return;
  const { ctx, dest, vol, now } = playback;
  for (let i = 0; i < count; i++) {
    const hz = 1150 + 210 * i;
    spawnTone(ctx, dest, "sine", hz, hz, .065, .12 * vol, now + .09 * i, .003);
  }
  if (count === 3) spawnTone(ctx, dest, "sine", 1880, 1880, .32, .12 * vol, now + .29, .004);
  spawnTone(ctx, dest, "sine", 940, 940, 0.84, 0.26 * vol, now, 0.004);
  spawnTone(ctx, dest, "sine", 1512, 1512, 0.48, 0.14 * vol, now, 0.003);
  spawnTone(ctx, dest, "sine", 2690, 2690, 0.21, 0.08 * vol, now, 0.002);
  spawnNoise(ctx, dest, "bandpass", 1750, 1050, 0.05, 0.07 * vol, now, 0.002, 1.6);
}

/** Two rising notes when a light finds you, or the full alarm once it is sure. */
export function playSecurityTone(alarm = false) {
  const playback = resolvePlayback();
  if (!playback) return;
  const { ctx, dest, vol, now } = playback;
  if (!alarm) {
    spawnTone(ctx, dest, "triangle", 520, 780, .16, .2 * vol, now, .01);
    return;
  }
  for (let i = 0; i < 4; i++) {
    const [low, high] = i % 2 ? [620, 610] : [880, 870];
    spawnTone(ctx, dest, "sawtooth", low, high, .15, .1 * vol, now + .16 * i, .008);
    spawnTone(ctx, dest, "triangle", low / 2, high / 2, .15, .16 * vol, now + .16 * i, .008);
  }
}

/** Squelch before and after a radio call. */
export function playRadioSquelch() {
  const playback = resolvePlayback();
  if (!playback) return;
  const { ctx, dest, vol, now } = playback;
  spawnNoise(ctx, dest, "bandpass", 2100, 1500, .09, .2 * vol, now, .004, 2.2);
  spawnTone(ctx, dest, "square", 1180, 1180, .05, .05 * vol, now + .1, .003);
}

/** Barcode chirp over the paper bag folding around a falling cart. */
export function playCheckoutBag(gain = 1, stolen = false) {
  const playback = resolvePlayback();
  if (!playback) return;
  const { ctx, dest, vol, now } = playback;
  const level = vol * gain;
  if (stolen) spawnTone(ctx, dest, "triangle", 640, 1280, .18, .24 * level, now + .06, .003);
  spawnTone(ctx, dest, "sine", 1350, 1800, 0.13, 0.18 * level, now, 0.004);
  spawnTone(ctx, dest, "sine", 110, 43, 0.25, 0.26 * level, now, 0.007);
  spawnNoise(ctx, dest, "bandpass", 1380, 640, 0.28, 0.31 * level, now + 0.014, 0.018, 0.75);
}

// * Victory fanfare, defeat sting, and Sudden Death tension hit moved to
// * src/announcer/announcerStings.js — those moments are announcer-owned now.

/**
 * Single short metronomic countdown tick (30ms square). Pitch and level rise
 * for the final three seconds; kept quiet so ten plays in a row don't grate.
 *
 * @param {number} secondsLeft Whole seconds remaining on the clock (10..1).
 */
export function playTimerTick(secondsLeft) {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const urgent = secondsLeft <= 3;
  const freq = urgent ? 2093 : 1568;
  const g = (urgent ? 0.14 : 0.09) * vol;
  spawnTone(ctx, dest, "square", freq, freq, 0.03, g, now);
}

/**
 * Round-start whoosh (~0.3s): rising triangle sweep with an airy noise layer —
 * the audio half of the GO! camera punch-in.
 */
export function playGoWhoosh() {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const g = 0.14 * vol;
  spawnTone(ctx, dest, "triangle", 220, 880, 0.28, g, now, 0.05);
  spawnNoise(ctx, dest, "bandpass", 500, 2600, 0.3, g * 0.6, now, 0.06, 1.2);
}

/**
 * Water entry splash (~0.3s): a bandpass noise sweep falling from bright spray to
 * a low slosh, plus a short high sprinkle tail. Non-positional like every other
 * SFX here; intensity (0..1) scales level and brightness.
 *
 * @param {number} intensity
 */
export function playWaterSplash(intensity = 0.5) {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const i = Math.min(Math.max(intensity, 0), 1);
  // * Runs hot for a synth SFX: at death time it competes with the shatter crash,
  // * underwater boom, and announcer (run-2 playtest: "isn't working or isn't audible").
  const g = (0.22 + i * 0.10) * vol;
  // * Surface slap: a sharp broadband transient right at entry — without it the
  // * splash reads as ambience instead of an impact (07-17 playtest: "needs a
  // * sfx to sell it"; the old level also sat under the music bed).
  spawnNoise(ctx, dest, "bandpass", 2600, 900, 0.05, g * 0.9, now, 0.004);
  // * Body: spray falling into a slosh.
  spawnNoise(ctx, dest, "bandpass", 1800 + i * 600, 300, 0.26 + i * 0.08, g, now, 0.015);
  // * Droplet sprinkle riding above the body, slightly delayed.
  spawnNoise(ctx, dest, "highpass", 3200, 2400, 0.16, g * 0.5, now + 0.05, 0.02);
}

/**
 * Underwater detonation (~0.5s): deep sine boom with a pitch drop, a muffled
 * mid crack, and a low boil tail — the audio half of spawnWaterDeathBurst.
 */
export function playWaterDeathBoom() {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const g = 0.2 * vol;
  // * Core boom: pitch falls through the sub range.
  spawnTone(ctx, dest, "sine", 90, 38, 0.45, g, now, 0.012);
  // * Muffled crack: what a sharp transient sounds like through a water column.
  spawnNoise(ctx, dest, "bandpass", 900, 400, 0.12, g * 0.5, now, 0.005);
  // * Boil tail: low noise swell as the surface churns.
  spawnNoise(ctx, dest, "lowpass", 500, 220, 0.5, g * 0.4, now + 0.08, 0.09);
}

/** A wooden crate giving way: a low thump, then boards snapping one by one. */
export function playCrateBreak(strength = 1) {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const g = .3 * strength * vol;
  spawnTone(ctx, dest, "sine", 165, 52, .17, g, now, .002);
  spawnNoise(ctx, dest, "lowpass", 900, 210, .15, g, now, .002, .8);
  for (const [delay, hz, level] of [[0,1500,1],[.028,2300,.7],[.061,1150,.8],[.115,1850,.4]]) {
    spawnNoise(ctx, dest, "bandpass", hz, hz*.55, .034, g*level, now+delay, .001, 2.4);
  }
}

/**
 * Crowd reaction swell (~1s): layered filtered-noise "crowd" rising and falling —
 * the rave audience finally makes noise on KOs and wins. intensity 0..1 scales
 * level and length (1 = victory roar).
 *
 * @param {number} intensity
 */
export function playCrowdCheer(intensity = 0.6) {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const i = Math.min(Math.max(intensity, 0), 1);
  const g = (0.05 + i * 0.06) * vol;
  const dur = 0.7 + i * 0.5;
  // * Body of the crowd: broad mid noise swelling in and decaying.
  spawnNoise(ctx, dest, "bandpass", 900, 700, dur, g, now, dur * 0.3, 0.5);
  // * "Voices" layer: higher, brighter, slightly delayed.
  spawnNoise(ctx, dest, "bandpass", 2200, 1600, dur * 0.85, g * 0.6, now + 0.06, dur * 0.25, 0.8);
}

/**
 * Grocery-spill clatter (~0.4s): a low cardboard thud plus a scatter of short
 * mid/high noise "taps" — cans, jars, and produce tumbling out of the cart. The
 * signature "cart dumps its load" payoff, procedural so it needs no samples.
 * Non-positional like every other sting; `count` (items spilled) scales density
 * and level so small spills stay quiet and big ones crash.
 *
 * @param {number} [count] Items that spilled (1..12+); drives tap count + level.
 * @param {number} [intensity] 0..1 ram intensity; adds a touch of level + brightness.
 */
export function playGrocerySpill(count = 6, intensity = 0.5) {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const i = Math.min(Math.max(intensity, 0), 1);
  const n = Math.min(Math.max(count, 1), 12);
  // * Small spills noticeably quieter than a full-cart dump.
  const level = Math.min(0.5 + n / 12, 1);
  const g = (0.055 + i * 0.05) * level * vol;

  // * Cardboard thud: the bulk of the load hitting the floor.
  spawnNoise(ctx, dest, "lowpass", 380, 150, 0.18, g * 1.1, now, 0.004, 0.7);
  spawnTone(ctx, dest, "sine", 150, 70, 0.16, g * 0.5, now, 0.004);

  // * Clatter: staggered short bandpass hits — cans/jars/produce scattering.
  const taps = Math.min(2 + Math.round(n / 2), 6);
  for (let t = 0; t < taps; t += 1) {
    const delay = 0.01 + Math.random() * (0.05 + n * 0.012);
    const bright = 1400 + Math.random() * 2200;
    spawnNoise(
      ctx, dest, "bandpass",
      bright, bright * 0.5,
      0.05 + Math.random() * 0.05,
      g * (0.5 + Math.random() * 0.4),
      now + delay, 0.002, 3.5,
    );
  }
}

/**
 * Soft UI click (~35ms) for menu buttons — a short high triangle blip over a quiet
 * sine transient. Kept subtle so rapid menu navigation never grates. Guarded/muted-aware
 * via resolvePlayback (silent until the AudioContext is unlocked).
 */
export function playUiClick() {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const g = 0.06 * vol;
  spawnTone(ctx, dest, "triangle", 1180, 1480, 0.035, g, now);
  spawnTone(ctx, dest, "sine", 600, 600, 0.03, g * 0.5, now);
}

/**
 * Light sparkle up-arpeggio E5→B5→E6 (~0.5s), triangle, for challenge completion.
 */
export function playChallengeComplete() {
  const p = resolvePlayback();
  if (!p) return;
  const { ctx, dest, vol, now } = p;
  const g = 0.13 * vol;
  const notes = [659.25, 987.77, 1318.5];
  for (let i = 0; i < notes.length; i++) {
    spawnTone(ctx, dest, "triangle", notes[i], notes[i], 0.2, g, now + i * 0.09);
  }
}
