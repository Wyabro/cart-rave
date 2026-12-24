// Three reusable cues for the Chapter 2 scenes. "night" is the patrol walk with
// room for dialogue. "brown" is the pressure cue. "code" is the Code Brown hit.
import { execFileSync } from "node:child_process";

const rate = 48000;
let mix, seed;

function rand() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

/** Synthesize a plucked upright bass, noir brass swell, muted vibraphone, or brushed snare click. */
function voice(start, len, midi, gain, kind) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  let phase = 0;
  const n = Math.round(rate * len);
  const base = Math.round(start * rate);
  for (let i = 0; i < n; i++) {
    const idx = base + i;
    if (idx < 0 || idx >= mix.length) break;
    const t = i / rate;
    const env = kind === "pluck"
      ? Math.min(1, t / 0.008) * Math.exp(-3.6 * t) * Math.min(1, (len - t) / 0.03)
      : kind === "vibe"
        ? Math.min(1, t / 0.015) * Math.exp(-1.5 * t) * Math.min(1, (len - t) / 0.08)
        : kind === "thump"
          ? Math.min(1, t / 0.005) * Math.exp(-5.4 * t)
          : Math.min(1, t / 0.09, (len - t) / 0.14);
    const vibrato = kind === "brass" ? 1 + 0.0028 * Math.sin(29 * t + midi)
      : kind === "thump" ? 1 + 0.72 * Math.exp(-26 * t)
        : 1;
    phase += (Math.PI * 2 * hz * vibrato) / rate;
    let v = Math.sin(phase);
    if (kind === "pluck") {
      v += 0.42 * Math.sin(phase * 2) + 0.16 * Math.sin(phase * 3) * Math.exp(-8 * t);
    } else if (kind === "vibe") {
      v += 0.22 * Math.sin(phase * 4) * Math.exp(-4.5 * t);
    } else if (kind === "brass") {
      for (let k = 2; k <= 7; k++) v += Math.sin(phase * k + 0.18 * k) / (k ** 0.92);
      v *= 0.62;
    } else if (kind === "thump") {
      v = (v + rand() * 0.28) * 0.9;
    }
    mix[idx] += v * env * gain;
  }
}

function brush(start, len, gain) {
  const n = Math.round(rate * len);
  const base = Math.round(start * rate);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const idx = base + i;
    if (idx < 0 || idx >= mix.length) break;
    const t = i / rate;
    const hp = rand() - lp;
    lp = 0.72 * lp + 0.28 * rand();
    const env = Math.min(1, t / 0.004) * Math.exp(-18 * t);
    mix[idx] += hp * env * gain;
  }
}

function render(name, seconds, compose) {
  mix = new Float32Array(rate * seconds);
  seed = 816;
  compose();
  for (let i = 0; i < mix.length; i++) {
    if (i > 3420) mix[i] += mix[i - 3420] * 0.22;
    if (i > 6480) mix[i] += mix[i - 6480] * 0.14;
    mix[i] = Math.max(-0.92, Math.min(0.92, mix[i])) * Math.min(1, (mix.length - i) / 7200);
  }
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "f32le", "-ar", "48000", "-ac", "1", "-i", "-",
    "-c:a", "libopus", "-b:a", "96k", `public/sounds/cup/${name}.opus`], { input: Buffer.from(mix.buffer) });
}

// Four bars at 0.4 s a beat, then the same walk a fourth up. Swing the brushes.
render("UB02-night", 48, () => {
  const walk = [38, 41, 43, 44, 45, 43, 41, 40, 38, 36, 33, 36, 38, 40, 41, 37];
  const chords = [[50, 57, 60, 64], [48, 55, 58, 62], [46, 53, 57, 60], [45, 52, 55, 61]];
  for (let i = 0; i < 120; i++) {
    const at = i * 0.4, bar = Math.floor(i / 16);
    voice(at, 0.37, walk[i % 16] + (bar === 2 ? 5 : 0), 0.066, "pluck");
    if (i % 2) brush(at + 0.02, 0.09, 0.016);
    if (i % 4 === 3) brush(at + 0.27, 0.05, 0.009);
    if (i % 8 === 0) for (const n of chords[(i / 8) % 4]) voice(at + 0.1, 2.7, n + (bar === 2 ? 5 : 0), 0.013, "vibe");
  }
  // A muted answer every other phrase, as if the detective had a thought.
  for (const at of [5.2, 11.6, 18, 24.4, 30.8, 37.2, 43.6]) for (const [i, n] of [62, 65, 64].entries()) voice(at + i * 0.2, 0.55, n, 0.021, "vibe");
});

render("UB02-brown", 32, () => {
  for (const at of [0, 4.2, 8.4, 12.6, 16.8, 21, 25.2]) {
    voice(at + 0.05, 0.8, 33, 0.11, "thump");
    for (const n of at % 12.6 === 8.4 ? [37, 44, 49, 52] : [38, 45, 50, 53]) voice(at + 0.06, 3.7, n, 0.019, "brass");
  }
  for (let i = 0; i < 70; i++) {
    voice(i * 0.42, 0.34, [38, 38, 41, 38, 44, 38, 43, 41][i % 8], 0.046, "pluck");
    if (i % 2) brush(i * 0.42, 0.07, 0.014);
  }
});

// Lower, louder and twice as fast. It starts under the whisper in the scene.
render("UB02-code", 17, () => {
  voice(3.4, 1.1, 26, 0.2, "thump");
  for (const n of [38, 45, 50, 53, 56]) voice(3.42, 2.1, n, 0.026, "brass");
  for (const [at, chord] of [[6.4, [36, 43, 48, 51]], [9, [34, 41, 46, 49]], [12.6, [38, 45, 50, 56, 62]]]) {
    voice(at, 0.8, 28, 0.15, "thump");
    for (const n of chord) voice(at + 0.02, at > 12 ? 3.4 : 2.1, n, 0.022, "brass");
  }
  for (let i = 0; i < 58; i++) {
    const at = 3.82 + i * 0.21;
    voice(at, 0.2, [26, 38, 26, 29, 38, 26, 32, 31][i % 8] + 12, 0.056, "pluck");
    brush(at, 0.05, i % 4 === 2 ? 0.032 : 0.011);
  }
});
console.log("Wrote UB02-night, UB02-brown and UB02-code");
