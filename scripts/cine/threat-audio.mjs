// node scripts/cine/threat-audio.mjs
// Stereo DSP ported from 628a65a6. Production cuts use the shot clock and separate voice bus.
import { nightShots } from "../../src/ui/nightShiftShots.js";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "../..");

const SR = 48000;
const TAIL_DURATION = 8.5;
const TAIL_FRAMES = Math.round(TAIL_DURATION * SR); // 408,000
const dbToLin = (db) => Math.pow(10, db / 20);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const smoothstep = (x) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};
const secToIdx = (s) => Math.round(s * SR);

function createRng(seed = 0x51a7c0de) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createStereoBus(frames) {
  return {
    L: new Float32Array(frames),
    R: new Float32Array(frames),
    length: frames,
  };
}

// ---------------------------------------------------------------------------
// Source Decoding (48 kHz Float32 via ffmpeg)
// ---------------------------------------------------------------------------
const stereoCache = new Map();
function readStereo(relPath) {
  if (!stereoCache.has(relPath)) {
    const abs = resolve(ROOT, relPath);
    const bytes = execFileSync(
      "ffmpeg",
      ["-v", "error", "-i", abs, "-ar", String(SR), "-ac", "2", "-f", "f32le", "-"],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    const interleaved = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    const frames = interleaved.length / 2;
    const L = new Float32Array(frames);
    const R = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      L[i] = interleaved[i * 2];
      R[i] = interleaved[i * 2 + 1];
    }
    stereoCache.set(relPath, { L, R, length: frames });
  }
  return stereoCache.get(relPath);
}

// 4-point Catmull-Rom / Hermite interpolation for artifact-free pitch shifting
function sampleHermite(arr, pos) {
  const len = arr.length;
  const i1 = Math.floor(pos);
  if (i1 < 0 || i1 >= len) return 0;
  const t = pos - i1;
  const y0 = i1 > 0 ? arr[i1 - 1] : arr[0];
  const y1 = arr[i1];
  const y2 = i1 + 1 < len ? arr[i1 + 1] : arr[len - 1];
  const y3 = i1 + 2 < len ? arr[i1 + 2] : y2;
  const c0 = y1;
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + c0;
}

// ---------------------------------------------------------------------------
// Biquad Filters (RBJ Cookbook) & 2-Pole State Variable Filter
// ---------------------------------------------------------------------------
function biquadCoeffs(type, freq, q = 0.7071) {
  const f = clamp(freq, 10, SR * 0.48);
  const w0 = (2 * Math.PI * f) / SR;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * Math.max(q, 0.05));

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  if (type === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "highpass") {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "bandpass") {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  }
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function filterMonoInPlace(buf, coeffs) {
  const { b0, b1, b2, a1, a2 } = coeffs;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x0 = buf[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
    buf[i] = y0;
  }
}

function filterStereoInPlace(L, R, coeffs) {
  filterMonoInPlace(L, coeffs);
  filterMonoInPlace(R, coeffs);
}

// Cytomic / ZDF 2-pole State Variable Filter (glitch-free under continuous modulation)
function createSVF() {
  return { ic1eq: 0, ic2eq: 0 };
}

function svfProcess(st, input, cutoffHz, q = 1.0) {
  const fc = clamp(cutoffHz, 20, SR * 0.45);
  const g = Math.tan((Math.PI * fc) / SR);
  const k = 1 / Math.max(q, 0.25);
  const a1 = 1 / (1 + g * (g + k));
  const a2 = g * a1;
  const a3 = g * a2;
  const v3 = input - st.ic2eq;
  const v1 = a1 * st.ic1eq + a2 * v3;
  const v2 = st.ic2eq + a2 * st.ic1eq + a3 * v3;
  st.ic1eq = 2 * v1 - st.ic1eq;
  st.ic2eq = 2 * v2 - st.ic2eq;
  return { lp: v2, bp: v1, hp: input - k * v1 - v2 };
}

// Short Schroeder allpass diffuser for natural outdoor concrete scatter
function applyAllpass(src, delayMs, g) {
  const d = Math.max(1, Math.round((delayMs / 1000) * SR));
  const out = new Float32Array(src.length);
  const buf = new Float32Array(d);
  let idx = 0;
  for (let i = 0; i < src.length; i++) {
    const x = src[i];
    const delayed = buf[idx];
    const v = x + g * delayed;
    buf[idx] = v;
    out[i] = delayed - g * v;
    idx = (idx + 1) % d;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stereo Clip Placement Engine
// ---------------------------------------------------------------------------
function addStereoClip(bus, relPath, opts) {
  const {
    at,
    from = 0,
    duration,
    db = 0,
    speed = 1,
    pan = 0,
    panEnd = pan,
    width = 1.0,
    attack = 0.004,
    release = 0.03,
    hpHz = 0,
    lpHz = 0,
    bpHz = 0,
    bpQ = 1.2,
    expDecay = 0,
    normMode = "peak", // "peak" | "rms" | "raw"
    slapback = null, // array of { ms, pan, gain, lpHz }
  } = opts;

  const src = readStereo(relPath);
  const startIdx = secToIdx(at);
  const reqFrames = Math.min(secToIdx(duration), bus.length - startIdx);
  if (reqFrames <= 0 || startIdx >= bus.length) return;

  const tmpL = new Float32Array(reqFrames);
  const tmpR = new Float32Array(reqFrames);
  const attN = Math.max(1, secToIdx(attack));
  const relN = Math.max(1, secToIdx(release));

  let srcPos = from * SR;
  for (let i = 0; i < reqFrames; i++) {
    if (srcPos >= src.length - 1) break;
    let l = sampleHermite(src.L, srcPos);
    let r = sampleHermite(src.R, srcPos);
    srcPos += speed;

    let env = 1;
    if (i < attN) env *= i / attN;
    if (i > reqFrames - relN) env *= (reqFrames - i) / relN;
    if (expDecay > 0) env *= Math.exp(-(i / SR) / expDecay);

    // M/S stereo width adjustment
    const mid = 0.5 * (l + r);
    const side = 0.5 * (l - r) * width;
    tmpL[i] = (mid + side) * env;
    tmpR[i] = (mid - side) * env;
  }

  if (hpHz > 0) filterStereoInPlace(tmpL, tmpR, biquadCoeffs("highpass", hpHz, 0.707));
  if (lpHz > 0) filterStereoInPlace(tmpL, tmpR, biquadCoeffs("lowpass", lpHz, 0.707));
  if (bpHz > 0) filterStereoInPlace(tmpL, tmpR, biquadCoeffs("bandpass", bpHz, bpQ));

  let ref = 1;
  if (normMode === "peak") {
    let peak = 0;
    for (let i = 0; i < reqFrames; i++) {
      peak = Math.max(peak, Math.abs(tmpL[i]), Math.abs(tmpR[i]));
    }
    ref = peak || 1;
  } else if (normMode === "rms") {
    let sumSq = 0;
    for (let i = 0; i < reqFrames; i++) sumSq += 0.5 * (tmpL[i] * tmpL[i] + tmpR[i] * tmpR[i]);
    ref = Math.sqrt(sumSq / reqFrames) || 1;
  }

  const gain = dbToLin(db) / ref;
  const invLen = 1 / Math.max(1, reqFrames - 1);

  for (let i = 0; i < reqFrames; i++) {
    const outIdx = startIdx + i;
    if (outIdx < 0 || outIdx >= bus.length) continue;
    const p = clamp(pan + (panEnd - pan) * (i * invLen), -1, 1);
    // Equal-power stereo balance preserving stereo image
    const angle = ((p + 1) * Math.PI) / 4;
    const gL = Math.cos(angle) * Math.SQRT2;
    const gR = Math.sin(angle) * Math.SQRT2;
    bus.L[outIdx] += tmpL[i] * gain * gL;
    bus.R[outIdx] += tmpR[i] * gain * gR;
  }

  // Optional outdoor concrete slapback echoes
  if (slapback && slapback.length > 0) {
    const monoSum = new Float32Array(reqFrames);
    for (let i = 0; i < reqFrames; i++) monoSum[i] = 0.5 * (tmpL[i] + tmpR[i]) * gain;
    for (const tap of slapback) {
      const tapBuf = new Float32Array(monoSum);
      if (tap.lpHz) filterMonoInPlace(tapBuf, biquadCoeffs("lowpass", tap.lpHz, 0.707));
      const delayIdx = startIdx + Math.round((tap.ms / 1000) * SR);
      const angle = ((clamp(tap.pan, -1, 1) + 1) * Math.PI) / 4;
      const gL = Math.cos(angle) * tap.gain;
      const gR = Math.sin(angle) * tap.gain;
      for (let i = 0; i < reqFrames; i++) {
        const outIdx = delayIdx + i;
        if (outIdx >= 0 && outIdx < bus.length) {
          bus.L[outIdx] += tapBuf[i] * gL;
          bus.R[outIdx] += tapBuf[i] * gR;
        }
      }
    }
  }
}
function renderAmbience(ambienceBus, mode = "full", trip = 0) {
  const roof = readStereo("public/sounds/ambience/rooftop_bed.opus");
  const total = ambienceBus.length;

  // Build filtered, stereo-widened rooftop wind track
  const windL = new Float32Array(total);
  const windR = new Float32Array(total);
  const offsetBase = mode === "full" ? Math.round(2.4 * SR) : Math.round(31.8 * SR);
  for (let i = 0; i < total; i++) {
    const srcIdx = (offsetBase + i) % roof.length;
    const mid = 0.5 * (roof.L[srcIdx] + roof.R[srcIdx]);
    const side = 0.5 * (roof.L[srcIdx] - roof.R[srcIdx]) * 1.48;
    windL[i] = mid + side;
    windR[i] = mid - side;
  }
  filterStereoInPlace(windL, windR, biquadCoeffs("highpass", 68, 0.707));
  filterStereoInPlace(windL, windR, biquadCoeffs("lowpass", 4800, 0.707));

  // Normalize rooftop wind reference RMS
  let sumSq = 0;
  for (let i = 0; i < total; i++) sumSq += 0.5 * (windL[i] * windL[i] + windR[i] * windR[i]);
  const windNorm = 1 / (Math.sqrt(sumSq / total) || 1);


  if (mode === "full") {
    for(let i=0;i<total;i++){
      const t=i/SR;
      const lamp=smoothstep((trip-t)/.05);
      const wind=dbToLin(-27+4*smoothstep((t-total/SR+1)/.9))*windNorm;
      const hum=.019*lamp*(Math.sin(120*Math.PI*t)+.37*Math.sin(240*Math.PI*t));
      const fan=.018*Math.sin(96*Math.PI*t);
      ambienceBus.L[i]+=windL[i]*wind+hum+fan;
      ambienceBus.R[i]+=windR[i]*wind+.86*hum+fan;
    }
  } else {
    // Tail mode (8.50 s): seamless continuation of midnight rooftop wind (-23.5 dB -> smooth fade out)
    for (let i = 0; i < total; i++) {
      const t = i / SR;
      let env = 1;
      if (t < 0.015) env *= t / 0.015;
      if (t > 4.6) env *= 1 - smoothstep((t - 4.6) / (TAIL_DURATION - 4.6));
      const g = dbToLin(-23.5) * windNorm * env;
      ambienceBus.L[i] += windL[i] * g;
      ambienceBus.R[i] += windR[i] * g;
    }

    // Subtle receding 48 Hz rooftop HVAC hum returning softly under the dying lockdown drone
    const hvacGain = dbToLin(-32.0);
    for (let i = 0; i < total; i++) {
      const t = i / SR;
      let env = smoothstep(t / 0.8);
      if (t > 4.8) env *= 1 - smoothstep((t - 4.8) / (TAIL_DURATION - 4.8));
      const l = 0.78 * Math.sin(2 * Math.PI * 48.0 * t) + 0.16 * Math.sin(2 * Math.PI * 96.0 * t);
      const r = 0.78 * Math.sin(2 * Math.PI * 48.14 * t + 0.6) + 0.16 * Math.sin(2 * Math.PI * 96.2 * t + 1.1);
      ambienceBus.L[i] += l * hvacGain * env;
      ambienceBus.R[i] += r * hvacGain * env;
    }
  }
}
function addIndustrialKlaxon(bus, opts) {
  const {
    at,
    duration = 0.80,
    db = -11.0,
    lpHz = 0, // optional distance muffling (used for tail echoes)
    bpHz = 900,
    bpQ = 1.65,
    echoScale = 1.0,
    seed = 0x10cd0001,
  } = opts;

  const rng = createRng(seed);
  const tailSec = 1.45;
  const totalN = secToIdx(duration + tailSec);
  const dry = new Float32Array(totalN);
  const bodyN = secToIdx(duration);

  // Exact harmonic foundation: 174.6 Hz + 233.1 Hz + 349.2 Hz (+ subtle dissonant grit)
  const voices = [
    { hz: 174.61 * 0.996, w: 0.42, pw: 0.42 },
    { hz: 174.61 * 1.004, w: 0.42, pw: 0.38 },
    { hz: 233.08 * 0.995, w: 0.36, pw: 0.44 },
    { hz: 233.08 * 1.005, w: 0.36, pw: 0.36 },
    { hz: 349.23 * 0.997, w: 0.28, pw: 0.40 },
    { hz: 349.23 * 1.003, w: 0.28, pw: 0.48 },
    { hz: 246.94, w: 0.11, pw: 0.35 }, // metallic horn edge
  ];
  const ph = voices.map((_, idx) => (idx * 0.17) % 1);

  for (let i = 0; i < bodyN; i++) {
    const t = i / SR;
    const rem = duration - t;

    // Pneumatic diaphragm spin-up (-3.8% -> 0% over 55 ms) & pressure spin-down (0% -> -7% over last 160 ms)
    let pitchMul = 1.0;
    if (t < 0.055) pitchMul = 0.962 + 0.038 * smoothstep(t / 0.055);
    else if (rem < 0.16) pitchMul = 1.0 - 0.072 * Math.pow(1 - rem / 0.16, 1.5);

    // Physical horn envelope
    let env = 1.0;
    if (t < 0.042) env *= smoothstep(t / 0.042);
    if (rem < 0.18) env *= smoothstep(rem / 0.18);

    // Subtle mechanical flutter (19 Hz pneumatic diaphragm vibration)
    const flutter = 0.95 + 0.05 * Math.sin(2 * Math.PI * 19.5 * t);

    let sum = 0;
    for (let v = 0; v < voices.length; v++) {
      ph[v] = (ph[v] + (voices[v].hz * pitchMul) / SR) % 1;
      const saw = 2 * ph[v] - 1;
      const sq = ph[v] < voices[v].pw ? 1 : -1;
      sum += (0.58 * saw + 0.42 * sq) * voices[v].w;
    }

    // Subtle pneumatic air burst on initial valve open
    const airBurst = t < 0.12 ? (rng() * 2 - 1) * 0.10 * (1 - t / 0.12) : 0;

    // Warm asymmetric horn saturation
    const driven = Math.tanh(2.55 * (sum + airBurst) + 0.14) - Math.tanh(0.14);
    dry[i] = driven * env * flutter;
  }

  // Parallel horn filtering: resonant 900 Hz bandpass + warm 380 Hz horn chest body
  const bpBand = new Float32Array(dry);
  filterMonoInPlace(bpBand, biquadCoeffs("bandpass", bpHz, bpQ));
  const bodyBand = new Float32Array(dry);
  filterMonoInPlace(bodyBand, biquadCoeffs("lowpass", 440, 0.85));

  const horn = new Float32Array(totalN);
  for (let i = 0; i < totalN; i++) horn[i] = 0.76 * bpBand[i] + 0.42 * bodyBand[i];
  filterMonoInPlace(horn, biquadCoeffs("highpass", 130, 0.707));
  if (lpHz > 0) filterMonoInPlace(horn, biquadCoeffs("lowpass", lpHz, 0.707));

  // Normalize horn core
  let peak = 0;
  for (let i = 0; i < bodyN; i++) peak = Math.max(peak, Math.abs(horn[i]));
  const scale = dbToLin(db) / (peak || 1);
  for (let i = 0; i < totalN; i++) horn[i] *= scale;

  // Wide stereo direct projection (slight Haas spread 9 ms so it envelops the rooftop)
  const startIdx = secToIdx(at);
  const haas = Math.round(0.009 * SR);
  for (let i = 0; i < totalN; i++) {
    const idxL = startIdx + i;
    const idxR = startIdx + i + haas;
    if (idxL >= 0 && idxL < bus.length) bus.L[idxL] += horn[i] * 0.88;
    if (idxR >= 0 && idxR < bus.length) bus.R[idxR] += horn[i] * 0.88;
  }

  // Concrete canyon slapback echoes: 140 ms L, 285 ms R, 435 ms L, 595 ms R (progressively darker)
  const echoes = [
    { ms: 140, pan: -0.78, gain: 0.42 * echoScale, lp: lpHz ? Math.min(lpHz, 1600) : 2300 },
    { ms: 285, pan: 0.78, gain: 0.27 * echoScale, lp: lpHz ? Math.min(lpHz, 1200) : 1650 },
    { ms: 435, pan: -0.62, gain: 0.15 * echoScale, lp: lpHz ? Math.min(lpHz, 950) : 1200 },
    { ms: 595, pan: 0.62, gain: 0.085 * echoScale, lp: lpHz ? Math.min(lpHz, 750) : 900 },
  ];

  for (const e of echoes) {
    const eBuf = applyAllpass(horn, 7.3, 0.35);
    filterMonoInPlace(eBuf, biquadCoeffs("lowpass", e.lp, 0.707));
    const d = startIdx + Math.round((e.ms / 1000) * SR);
    const angle = ((e.pan + 1) * Math.PI) / 4;
    const gL = Math.cos(angle) * e.gain;
    const gR = Math.sin(angle) * e.gain;
    for (let i = 0; i < totalN; i++) {
      const idx = d + i;
      if (idx >= 0 && idx < bus.length) {
        bus.L[idx] += eBuf[i] * gL;
        bus.R[idx] += eBuf[i] * gR;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5. Layered Real Foley & Tactile Impacts
// ---------------------------------------------------------------------------
function addSubDrop(bus, at, startHz, endHz, duration, db, decayTau) {
  const startIdx = secToIdx(at);
  const n = Math.min(secToIdx(duration), bus.length - startIdx);
  if (n <= 0) return;
  const gain = dbToLin(db);
  const attN = Math.max(1, Math.round(0.0025 * SR));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const hz = endHz + (startHz - endHz) * Math.exp(-t / 0.068);
    ph += (2 * Math.PI * hz) / SR;
    let env = Math.exp(-t / decayTau);
    if (i < attN) env *= i / attN;
    if (i > n - Math.round(0.025 * SR)) env *= (n - i) / Math.round(0.025 * SR);
    const s = Math.sin(ph) * env * gain;
    bus.L[startIdx + i] += s;
    bus.R[startIdx + i] += s;
  }
}

function addBreakerDieBuzz(bus, at, db, pan) {
  // Brief 140 ms 60 Hz / 120 Hz transformer sag dying off as the floodlights extinguish
  const startIdx = secToIdx(at);
  const n = Math.min(secToIdx(0.16), bus.length - startIdx);
  if (n <= 0) return;
  const gain = dbToLin(db);
  const angle = ((pan + 1) * Math.PI) / 4;
  const gL = Math.cos(angle) * gain;
  const gR = Math.sin(angle) * gain;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const hz = 60 * (1 - 0.35 * (t / 0.16));
    ph += (2 * Math.PI * hz) / SR;
    const env = Math.exp(-t / 0.055) * (i < 120 ? i / 120 : 1);
    const s = (0.65 * Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.18 * Math.sin(3 * ph)) * env;
    bus.L[startIdx + i] += s * gL;
    bus.R[startIdx + i] += s * gR;
  }
}

function breakers(foleyBus){
  // 10.49 s & 10.70 s: TWO HEAVY ELECTRICAL BREAKER-BOX BLACKOUT CLUNKS
  const breakers = [
    { at: 10.49, pan: -0.26, cbSpeed: 0.68, gtSpeed: 0.78, db: -8.5 },
    { at: 10.70, pan: 0.26, cbSpeed: 0.62, gtSpeed: 0.72, db: -7.5 },
  ];
  for (const br of breakers) {
    addStereoClip(foleyBus, "public/sounds/gameplay/cameraBreak.opus", {
      at: br.at,
      from: 0.0,
      duration: 0.34,
      db: br.db,
      speed: br.cbSpeed,
      pan: br.pan,
      hpHz: 75,
      lpHz: 5200,
      attack: 0.002,
      release: 0.11,
      slapback: [
        { ms: 85, pan: -br.pan, gain: 0.22, lpHz: 1900 },
        { ms: 175, pan: br.pan * 0.8, gain: 0.11, lpHz: 1200 },
      ],
    });
    addStereoClip(foleyBus, "public/sounds/gameplay/gateToll.opus", {
      at: br.at,
      from: 0.0,
      duration: 0.26,
      db: br.db - 2.0,
      speed: br.gtSpeed,
      pan: br.pan * 0.7,
      hpHz: 45,
      lpHz: 2400,
      attack: 0.002,
      release: 0.09,
    });
    addSubDrop(foleyBus, br.at, 66, 48, 0.18, br.db - 2.2, 0.065);
    addBreakerDieBuzz(foleyBus, br.at + 0.015, br.db - 12.5, br.pan);
  }

}
function slam(foleyBus, hit){
  // hit - .44 s: Heavy pneumatic hydraulic hiss (airBrake.opus, stereo wide) + barrier descent weight
  addStereoClip(foleyBus, "public/sounds/gameplay/airBrake.opus", {
    at: hit - .44,
    from: 0.0,
    duration: 0.62,
    db: -11.5,
    speed: 0.94,
    width: 1.35,
    hpHz: 160,
    attack: 0.012,
    release: 0.14,
  });
  addStereoClip(foleyBus, "public/sounds/gameplay/cartRoll.opus", {
    at: hit - .40,
    from: 1.1,
    duration: 0.42,
    db: -18.0,
    speed: 0.72,
    width: 1.1,
    hpHz: 55,
    lpHz: 520,
    attack: 0.05,
    release: 0.04,
  });

  // hit s: MASSIVE STEEL BARRIER SLAM
  // Layered clang (0.78x) + scrapHeap tight transient + 40 Hz shockwave boom (68 -> 36 Hz, 0.45 s) + concrete slapback
  addStereoClip(foleyBus, "public/sounds/clang.opus", {
    at: hit,
    from: 0.0,
    duration: 0.175,
    db: -5.2,
    speed: 0.78,
    pan: 0.04,
    hpHz: 60,
    attack: 0.001,
    release: 0.045,
    slapback: [
      { ms: 95, pan: -0.65, gain: 0.28, lpHz: 2100 },
      { ms: 185, pan: 0.68, gain: 0.19, lpHz: 1450 },
      { ms: 310, pan: -0.52, gain: 0.10, lpHz: 1000 },
    ],
  });
  addStereoClip(foleyBus, "public/sounds/gameplay/scrapHeap.opus", {
    at: hit + .002,
    from: 0.0,
    duration: 0.42,
    db: -8.5,
    speed: 0.86,
    pan: -0.05,
    width: 1.3,
    hpHz: 135,
    lpHz: 6500,
    attack: 0.003,
    release: 0.18,
    expDecay: 0.22,
    slapback: [{ ms: 120, pan: 0.55, gain: 0.18, lpHz: 1800 }],
  });
  // Clean punchy 40 Hz tactile sub-bass shockwave boom (68 Hz -> 36 Hz, 0.45 s, zero mud!)
  addSubDrop(foleyBus, hit, 68, 36, 0.45, -5.8, 0.16);
  // Subtle bolted structural steel beam ring modes (168 Hz + 296 Hz, damped metallic plate decay)
  {
    const s0 = secToIdx(hit);
    const n = Math.min(secToIdx(0.46), foleyBus.length - s0);
    const g = dbToLin(-17.5);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const env = Math.exp(-t / 0.14) * (i < 96 ? i / 96 : 1);
      const l = (0.62 * Math.sin(2 * Math.PI * 168 * t) + 0.38 * Math.sin(2 * Math.PI * 296 * t + 0.5)) * env * g;
      const r = (0.62 * Math.sin(2 * Math.PI * 170.5 * t + 0.3) + 0.38 * Math.sin(2 * Math.PI * 293 * t + 1.1)) * env * g;
      foleyBus.L[s0 + i] += l;
      foleyBus.R[s0 + i] += r;
    }
  }

  // hit + .12 s: Mechanical latch lock
  addStereoClip(foleyBus, "public/sounds/gameplay/armorRepair.opus", {
    at: hit + .12,
    from: 0.35,
    duration: 0.26,
    db: -11.5,
    speed: 0.92,
    pan: 0.08,
    hpHz: 320,
    attack: 0.003,
    release: 0.075,
  });
  addStereoClip(foleyBus, "public/sounds/gameplay/gateToll.opus", {
    at: hit + .125,
    from: 0.0,
    duration: 0.18,
    db: -13.5,
    speed: 1.08,
    pan: -0.06,
    hpHz: 220,
    attack: 0.002,
    release: 0.06,
  });

}
function buildGameplayTail() {
  const tailBus = createStereoBus(TAIL_FRAMES);

  // Rooftop midnight wind + faint HVAC hum continuing smoothly at the handoff
  renderAmbience(tailBus, "tail");

  // Low industrial rooftop drone (43.65 Hz F1 + dark filtered analog brass tail + sd_tension)
  const sd = readStereo("public/sounds/ambience/sd_tension.opus");
  const svfL = createSVF();
  const svfR = createSVF();
  const f1 = 43.6535;
  let phSub = 0, phL = 0, phR = 0.28, phOctL = 0.14, phOctR = 0.62;

  for (let i = 0; i < TAIL_FRAMES; i++) {
    const t = i / SR;
    let env = 1;
    if (t < 0.015) env *= t / 0.015;
    // Gradual recession from active post-braam intensity down into Night Shift gameplay
    env *= Math.exp(-t / 4.2);
    if (t > 5.4) env *= 1 - smoothstep((t - 5.4) / (TAIL_DURATION - 5.4));

    phSub += (2 * Math.PI * f1) / SR;
    phL = (phL + (f1 * 1.003) / SR) % 1;
    phR = (phR + (f1 * 0.997) / SR) % 1;
    phOctL = (phOctL + (f1 * 2.004) / SR) % 1;
    phOctR = (phOctR + (f1 * 1.996) / SR) % 1;

    const sub = Math.sin(phSub);
    const bodyL = Math.tanh(1.9 * (0.65 * (2 * phL - 1) + 0.35 * (2 * phOctL - 1))) / Math.tanh(1.9);
    const bodyR = Math.tanh(1.9 * (0.65 * (2 * phR - 1) + 0.35 * (2 * phOctR - 1))) / Math.tanh(1.9);

    const cutoff = 310 - 170 * smoothstep(t / 7.5);
    const fL = svfProcess(svfL, bodyL, cutoff, 1.15).lp;
    const fR = svfProcess(svfR, bodyR, cutoff, 1.15).lp;

    const sdIdxL = (i + Math.round(7.5 * SR)) % sd.length;
    const sdIdxR = (sdIdxL + Math.round(0.018 * SR)) % sd.length;

    const g = dbToLin(-14.6) * env;
    tailBus.L[i] += (0.56 * sub + 0.50 * fL + 0.16 * sd.L[sdIdxL]) * g;
    tailBus.R[i] += (0.56 * sub + 0.50 * fR + 0.16 * sd.R[sdIdxR]) * g;
  }

  // Receding distant lockdown klaxon echoes (progressively quieter, darker, more reverberant)
  addIndustrialKlaxon(tailBus, {
    at: 0.72,
    duration: 0.76,
    db: -15.8,
    lpHz: 1180,
    bpHz: 800,
    bpQ: 1.45,
    echoScale: 1.25,
    seed: 0x7a110001,
  });
  addIndustrialKlaxon(tailBus, {
    at: 3.05,
    duration: 0.70,
    db: -21.8,
    lpHz: 740,
    bpHz: 650,
    bpQ: 1.3,
    echoScale: 1.35,
    seed: 0x7a110002,
  });
  addIndustrialKlaxon(tailBus, {
    at: 5.40,
    duration: 0.64,
    db: -28.5,
    lpHz: 500,
    bpHz: 520,
    bpQ: 1.2,
    echoScale: 1.4,
    seed: 0x7a110003,
  });

  // Final smooth cosine tail fade over last 0.45 s to guarantee digital zero at 8.500 s
  const fadeN = Math.round(0.45 * SR);
  for (let i = 0; i < fadeN; i++) {
    const idx = TAIL_FRAMES - fadeN + i;
    const w = 0.5 * (1 + Math.cos((Math.PI * i) / fadeN));
    tailBus.L[idx] *= w;
    tailBus.R[idx] *= w;
  }

  return tailBus;
}

// ---------------------------------------------------------------------------
// 7. Mastering Chain & Verification Stats
// ---------------------------------------------------------------------------
function encodeStereoOpus(bus, outPath, masterGainDb = 0) {
  mkdirSync(dirname(outPath), { recursive: true });
  const gain = dbToLin(masterGainDb);
  const interleaved = new Float32Array(bus.length * 2);
  for (let i = 0; i < bus.length; i++) {
    interleaved[i * 2] = bus.L[i] * gain;
    interleaved[i * 2 + 1] = bus.R[i] * gain;
  }

  // Exact mastering chain: 28 Hz subsonic HPF -> zero-auto-level latency-compensated limiter @ 0.88 (-1.11 dBFS) -> 160k stereo Opus
  execFileSync(
    "ffmpeg",
    [
      "-v", "error",
      "-y",
      "-f", "f32le",
      "-ar", String(SR),
      "-ac", "2",
      "-i", "-",
      "-af", "highpass=f=28,alimiter=limit=0.88:attack=3:release=80:level=0:latency=1",
      "-c:a", "libopus",
      "-b:a", "160k",
      "-ac", "2",
      "-ar", String(SR),
      outPath,
    ],
    {
      input: Buffer.from(interleaved.buffer),
      maxBuffer: 32 * 1024 * 1024,
    },
  );
}

// Follow the real recordings in 10 ms blocks. Look ahead for plosives, then
// hold through syllable gaps. Bake gain only, never speech, into both stems.
function duckEnvelope(shots, frames) {
  const envelope = new Float32Array(frames);
  for (const shot of shots) {
    if (!shot.line) continue;
    const voice = readStereo("public/sounds/cup/" + shot.line + ".opus");
    const first = secToIdx(shot.startSec + shot.at);
    for (let i = 0; i < voice.length; i += 480) {
      let sum = 0;
      for (let j = i; j < Math.min(i+480, voice.length); j++) sum += voice.L[j]**2;
      if (Math.sqrt(sum/480) > .006) envelope.fill(1, Math.max(0, first+i-2400), first+i+3840);
    }
  }
  let level = 0;
  for (let i = 0; i < frames; i++) {
    level += (envelope[i]-level) * (envelope[i] ? .002 : .00019);
    envelope[i] = level;
  }
  return envelope;
}

function build(id) {
  const shots = nightShots(id);
  const seconds = shots.at(-1).startSec + shots.at(-1).duration;
  const frames = secToIdx(seconds);
  const effects = createStereoBus(frames), tension = createStereoBus(frames);
  const lockdown = id === "lockdown";
  renderAmbience(effects, "full", lockdown ? 10.49 : 5.24);
  const clip = (name, at, duration, db, speed, pan = 0, from = 0) =>
    addStereoClip(effects, "public/sounds/" + name + ".opus",
      {at, duration, db, speed, pan, from, hpHz:65, lpHz:4600, release:.065});
  if (lockdown) {
    clip("vent-whoosh", 1.91, .76, -24, .71);
    for (const [i,t] of [3.32,3.60,3.89].entries())
      clip("gameplay/armorRepair", t, .13, -21, .88+.07*i, -.23, .055);
    clip("gameplay/wetWheels", 9.91, 1.68, -21, .88, .34);
    breakers(effects);
    addIndustrialKlaxon(effects, {at:10.82, duration:.73, db:-11});
    slam(effects,11.65);
    addIndustrialKlaxon(effects, {at:11.98, duration:.52, db:-13, lpHz:1850});
    for (const [i,t] of [12.85,13.35,13.77].entries()) {
      clip("clang", t, .14, -17-i*2, .8-.08*i, .21);
      clip("gameplay/scrapHeap", t+.005, .17, -20-i*2, .78, .25);
    }
  } else {
    clip("gameplay/airBrake", 2, .53, -14, .75, .23);
    for (const at of [2.45,2.58,5.38]) {
      clip("clang", at, .25, -10, .6);
      addSubDrop(effects, at, 86, 41, .32, -9, .13);
    }
    for (const [i,at] of [3.15,4.31,4.67,5.15].entries()) {
      clip("gameplay/cartRoll", at, i ? .26 : .5, -17, .59, -.2, 1.1);
      clip("gameplay/armorRepair", at+.04, .31, -14, .73, .12, .35);
    }
    addIndustrialKlaxon(effects, {at:5.24, duration:.55, db:-10});
    clip("gameplay/airBrake",7.55,.36,-17,.68,-.24);
    slam(effects,8.3);
    addIndustrialKlaxon(effects, {at:8.6, duration:.75, db:-14, lpHz:1060});
  }
  const duck = duckEnvelope(shots, frames);
  const [hold, line] = lockdown ? [13.91,14.11] : [5.94,6.34];
  addStereoClip(tension, "public/sounds/ambience/sd_tension.opus",
    {at:0, duration:seconds, speed:.87, db:-23, lpHz:310, normMode:"rms"});
  for (let i=0; i<frames; i++) {
    const t=i/SR;
    const pocket = (a,b) => smoothstep((t-a)/.065) * smoothstep((b-t)/.055);
    const still = 1 - pocket(hold,line+.015);
    const stare = lockdown ? 1-.88*pocket(6.2,7.8) : 1;
    const env = smoothstep(t/.09)*still*stare;
    const rise = smoothstep((t-(lockdown ? 7.8 : 2))/2.7);
    for (const channel of ["L","R"]) {
      effects[channel][i] *= env*(1-.75*duck[i]);
      tension[channel][i] += (.048+.054*rise)*Math.sin(2*Math.PI*43.6535*t);
      tension[channel][i] *= env*(1-.72*duck[i]);
    }
  }
  encodeStereoOpus(effects, resolve(ROOT, "public/sounds/cup/" + id + "-steel.opus"), .5);
  encodeStereoOpus(tension, resolve(ROOT, "public/sounds/cup/" + id + "-tension.opus"), .5);
}
build("lockdown");
build("codeBrown");
encodeStereoOpus(buildGameplayTail(), resolve(ROOT, "public/sounds/cup/roof-tail.opus"), 1.5);
