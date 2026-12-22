// Meyda data from scripts/analyze-rave-music.cjs. Each 24 Hz frame stores six
// beat controls, 16 frequency bands, then three meters per stereo channel.
const stride = 28;
const tracks = new Map([
  ["music.opus", new URL("./music.bin", import.meta.url).href],
  ["song2.opus", new URL("./song2.bin", import.meta.url).href],
  ["nightshift.opus", new URL("./nightshift.bin", import.meta.url).href],
  ["nightshift2.opus", new URL("./nightshift2.bin", import.meta.url).href],
]);
/** @type {Map<string, Uint8Array | null>} */
const cache = new Map();

// Scratch storage shared by all Cart Rave effects for this render tick only.
const frame = {
  env: 0, low: 0, mid: 0, high: 0, phase: 0, bank: 0,
  trail: new Float32Array(5), bands: new Float32Array(16), meters: new Float32Array(6),
};
const delays = [0, 1, 3, 4, 5];

export function sampleRaveFrame(data, seconds) {
  const offset = Math.floor(seconds * 24) * stride;
  if (!Number.isFinite(seconds) || offset < 0 || offset + stride > data.length) return null;
  frame.env = data[offset] / 255;
  frame.low = data[offset + 1] / 255;
  frame.mid = data[offset + 2] / 255;
  frame.high = data[offset + 3] / 255;
  frame.phase = data[offset + 4] / 255;
  frame.bank = data[offset + 5] / 255;
  for (let i = 0; i < delays.length; i++) frame.trail[i] = data[offset - delays[i] * stride] / 255 || 0;
  for (let i = 0; i < 16; i++) frame.bands[i] = data[offset + 6 + i] / 255;
  for (let i = 0; i < 6; i++) frame.meters[i] = data[offset + 22 + i] / 255;
  return frame;
}

// Never block playback. Use the existing beat until the current track is ready.
export function raveMusicFrame(name, seconds) {
  const url = tracks.get(name);
  if (!url) return null;
  if (!cache.has(name)) {
    cache.set(name, null);
    fetch(url).then(async response => {
      if (!response.ok) return;
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.length % stride === 0) cache.set(name, data);
    }).catch(() => {});
  }
  const data = cache.get(name);
  return data ? sampleRaveFrame(data, seconds) : null;
}
