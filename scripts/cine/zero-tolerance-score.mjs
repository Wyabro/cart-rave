// Original Chapter 2 Scene 1 ("Zero Tolerance") stealth-jazz & procedural brass underscore.
// Renders dry procedural cues into a single 24.0 s mono 48 kHz Opus asset.
import { execFileSync } from "node:child_process";

const rate = 48000;
const seconds = 24;
const mix = new Float32Array(rate * seconds);
let seed = 816;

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

// 1. Opening stealth patrol (0.0–6.4 s): upright D-minor walking bass + brushed pulse + cool Dm9 vibes.
const walk = [38, 41, 43, 44, 45, 43, 41, 40, 38, 41, 45, 43, 41, 40, 38, 33];
for (let i = 0; i < walk.length; i++) {
  const at = i * 0.4;
  voice(at, 0.36, walk[i], i < 8 ? 0.088 : 0.054, "pluck");
  if (i % 2 === 1) brush(at, 0.09, i < 8 ? 0.022 : 0.014);
}
for (const n of [50, 57, 60, 64, 67]) voice(0.15, 2.85, n, 0.016, "vibe");
for (const n of [48, 55, 58, 62]) voice(3.25, 2.75, n, 0.012, "vibe");

// 2. Beat 3 (6.4–9.4 s): dry comedic pause — just one low muted bass tap when Karen enters.
voice(6.48, 0.48, 38, 0.058, "pluck");

// 3. Beat 4 (9.4–13.0 s): comedic cover-blown stinger + sneaky tiptoe retreat plucks.
for (const [i, n] of [57, 56, 55, 50].entries()) {
  voice(9.44 + i * 0.075, 0.22, n, 0.055, "pluck");
}
const retreat = [38, 41, 43, 41, 38, 36, 38, 41];
for (let i = 0; i < retreat.length; i++) {
  const at = 11.18 + i * 0.21;
  voice(at, 0.18, retreat[i], 0.076, "pluck");
  brush(at + 0.1, 0.06, 0.018);
}

// 4. Beats 5–6 (13.0–20.8 s): Officer Earl authoritative brass motif + steady patrol pulse.
voice(13.05, 0.72, 33, 0.11, "thump");
for (const n of [38, 45, 50, 53]) voice(13.08, 3.4, n, 0.024, "brass");
for (let i = 0; i < 8; i++) {
  const at = 13.4 + i * 0.42;
  voice(at, 0.34, i % 2 ? 45 : 38, 0.042, "pluck");
}
// Beat 6 CRT reveal & sixteen-minute indictment: tense low brass drone + rhythmic pulse.
voice(16.82, 0.65, 36, 0.095, "thump");
for (const n of [36, 43, 48, 51]) voice(16.86, 3.8, n, 0.02, "brass");
for (let i = 0; i < 9; i++) {
  const at = 17.05 + i * 0.41;
  voice(at, 0.3, i % 2 ? 43 : 36, 0.036, "pluck");
  if (i % 2 === 1) brush(at, 0.07, 0.014);
}

// 5. Beat 7 (20.8–24.0 s): Lockdown barrier slam brass sting + dry unresolved noir hold.
voice(21.42, 0.85, 31, 0.14, "thump");
for (const n of [38, 45, 50, 53, 57, 61]) voice(21.42, 2.35, n, 0.025, "brass");
for (const n of [50, 57, 60, 64]) voice(22.3, 1.55, n, 0.015, "vibe");

// Subtle rooftop reverb tail + clean fade-out to zero before 24.0 s.
for (let i = 0; i < mix.length; i++) {
  if (i > 3420) mix[i] += mix[i - 3420] * 0.22;
  if (i > 6480) mix[i] += mix[i - 6480] * 0.14;
  mix[i] = Math.max(-0.92, Math.min(0.92, mix[i]));
  mix[i] *= Math.min(1, (mix.length - i) / 7200);
}

execFileSync(
  "ffmpeg",
  ["-loglevel", "error", "-y", "-f", "f32le", "-ar", "48000", "-ac", "1", "-i", "-", "-c:a", "libopus", "-b:a", "112k", "public/sounds/cup/UB01-patrol.opus"],
  { input: Buffer.from(mix.buffer) },
);
console.log("Wrote public/sounds/cup/UB01-patrol.opus (24.0 s)");
