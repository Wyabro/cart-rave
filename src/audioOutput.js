// Share one output stage between Howler and the THREE listener (procedural sounds).
// A WaveShaper clamps its input to ±1. Feed it a quarter-scale sum so even a
// four-cart pileup reaches the soft knee before the browser clips the signal.
const RANGE = 4;
// Reserve a little more than 1.5 dB for reconstruction peaks after oversampling.
const KNEE = .70;
const CEILING = .84;

/** @param {AudioContext} context @param {GainNode} [listenerGain] */
export function createAudioOutput(context, listenerGain) {
  // Minimal contexts without WaveShaper support keep their direct output.
  if (!context.createWaveShaper) return context.destination;
  const input = context.createGain();
  input.gain.value = 1 / RANGE;
  const shaper = context.createWaveShaper();
  const curve = new Float32Array(4097);
  const room = CEILING - KNEE;
  for (let i = 0; i < curve.length; i++) {
    const x = RANGE * (2 * i / (curve.length - 1) - 1);
    const over = Math.abs(x) - KNEE;
    curve[i] = over <= 0 ? x : Math.sign(x) * (KNEE + room * Math.tanh(over / room));
  }
  shaper.curve = curve;
  shaper.oversample = "2x";
  input.connect(shaper);
  shaper.connect(context.destination);
  if (listenerGain?.context === context) {
    listenerGain.disconnect(context.destination);
    listenerGain.connect(input);
  }
  return input;
}
