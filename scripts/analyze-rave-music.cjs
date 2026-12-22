// Run from the repo root with FFmpeg on PATH after:
// npm install --prefix .diag-captures/meyda --no-audit --no-fund --ignore-scripts meyda@5.6.3
// node scripts/analyze-rave-music.cjs
// Offline only. These thresholds assume the mastered Cart Rave and Night Shift songs and a 24 kHz Hann window.
const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const path = require("node:path");
const meyda = require("node:module").createRequire(path.resolve(".diag-captures/meyda/package.json"))("meyda");
const root = path.resolve(__dirname, "..");
meyda.sampleRate = 24000;
meyda.bufferSize = 2048;
meyda.windowingFunction = "hanning";
const bins = [3, 5, 8, 12, 17, 24, 33, 45, 61, 84, 117, 159, 223, 316, 442, 617, 881];
const clamp = x => Math.max(0, Math.min(1, x));
const mean = a => a.reduce((sum, x) => sum + x, 0) / a.length;

// Measure energy and positive spectral change every 10 ms. Only isolated bass peaks
// trigger the chase. The decay and attack constants below assume this interval.
function analyzeBeats(pcm) {
  const rows = [];
  let prev = [];
  for (let start = 0; start + 2048 <= pcm.length; start += 240) {
    const a = meyda.extract("amplitudeSpectrum", pcm.subarray(start, start + 2048));
    let bass = 0, mid = 0, air = 0, hit = 0, click = 0;
    for (let j = 3; j < 900; j++) {
      const rise = Math.max(0, a[j] - (prev[j] || 0));
      if (j <= 13) {
        bass += a[j] ** 2;
        hit += rise ** 2;
      } else if (j < 160) {
        mid += a[j] ** 2;
      } else {
        air += a[j] ** 2;
        click += rise ** 2;
      }
    }
    rows.push([bass, mid, air, hit, click].map(Math.sqrt));
    prev = a;
  }
  let last = -100, count = 0, env = 0, low = 0, mid = 0, high = 0;
  const beats = rows.map(([bass, body, air, hit, click], i) => {
    if (hit > 62 && i - last >= 20 && rows.slice(Math.max(0, i - 8), i + 10).every(r => r[3] <= hit)) {
      last = i;
      count++;
      env = clamp((hit - 40) / 50);
    }
    env *= 0.955;
    high = Math.max(high * 0.93, clamp((click - 10) / 19) * 0.7 + clamp((air - 28) / 69) * 0.3);
    low += 0.12 * (clamp((bass - 40) / 230) - low);
    mid += 0.095 * (clamp((body - 50) / 100) - mid);
    return [env, low, mid, high, Math.min(0.99, (i - last) / 46), count % 2];
  });
  console.log(count, "bass peaks");
  return beats;
}

function spectrum(pcm, center, channel) {
  const samples = new Float32Array(2048);
  for (let j = 0; j < samples.length; j++) samples[j] = pcm[2 * (center + j - 1024) + channel] || 0;
  const a = meyda.extract("amplitudeSpectrum", samples);
  return bins.slice(1).map((stop, k) => {
    let energy = 0;
    for (let i = bins[k]; i < stop; i++) energy += a[i] ** 2;
    return Math.sqrt(energy);
  });
}

for (const name of ["music", "song2", "nightshift", "nightshift2"]) {
  const decode = channels => {
    const data = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(root, "public/sounds", name + ".opus"),
    "-ac", channels, "-ar", "24000", "-f", "f32le", "pipe:1"], { maxBuffer: 64 * 1024 * 1024 });
    return new Float32Array(data.buffer, data.byteOffset, data.length / 4);
  };
  const beats = analyzeBeats(decode("1"));
  const pcm = decode("2");
  const frames = Array.from({ length: Math.ceil(pcm.length / 2000) }, (_, i) =>
    [spectrum(pcm, i * 1000, 0), spectrum(pcm, i * 1000, 1)]);
  // Share the range across channels so stereo differences survive normalization.
  const ranges = bins.slice(1).map((_, i) => {
    const values = frames.flatMap(pair => pair.map(side => side[i])).sort((a, b) => a - b);
    return [values[Math.floor(values.length * 0.08)] * 0.75, values[Math.floor(values.length * 0.985)]];
  });
  const last = [[], []];
  const bytes = frames.flatMap((pair, f) => {
    const sides = pair.map((side, c) => side.map((v, i) => {
      const [lo, hi] = ranges[i];
      const value = clamp((v - lo) / (hi - lo || 1)) ** 0.78;
      return last[c][i] = Math.max((last[c][i] || 0) * 0.72, value);
    }));
    const bands = sides[0].map((x, i) => (x + sides[1][i]) / 2);
    const meters = sides.flatMap(side => [[0, 4], [4, 10], [10, 16]].map(([i, j]) =>
      clamp(1.13 * mean(side.slice(i, j)) ** 1.18)));
    return [...beats[Math.max(0, Math.min(beats.length - 1, Math.round((f * 1000 - 1024) / 240)))], ...bands, ...meters].map(v => Math.round(v * 255));
  });
  writeFileSync(path.join(root, "src/music", name + ".bin"), Buffer.from(bytes));
  console.log(name, frames.length, "frames");
}
