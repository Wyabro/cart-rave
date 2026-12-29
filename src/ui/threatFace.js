const SHAPES = /** @type {const} */ (["charge", "boost", "hop", "hit", "fall"]);
const MAX_HOP_APERTURE = 0.08;
/**
 * Grounded rest & speech morph-target mixes.
 * Zero cartoon pink-tongue "O" mouths (`hop` capped strictly <= 0.08 even on shock).
 * @type {Record<string, { rest: Partial<Record<typeof SHAPES[number], number>>, talk: Partial<Record<typeof SHAPES[number], number>> }>}
 */
export const CINE_MOODS = {
  // Stoic / authoritative (Earl, Gary)
  stoic: {
    rest: { fall: 0.48, charge: 0.28 },
    talk: { fall: 0.35, charge: 0.42, boost: 0.14 },
  },
  glare: {
    rest: { fall: 0.56, charge: 0.34 },
    talk: { fall: 0.38, charge: 0.44, boost: 0.12 },
  },
  stern: {
    rest: { fall: 0.52, charge: 0.38 },
    talk: { fall: 0.34, charge: 0.46, boost: 0.14 },
  },
  command: {
    rest: { fall: 0.42, charge: 0.48 },
    talk: { fall: 0.28, charge: 0.52, boost: 0.16 },
  },
  inspect: {
    rest: { fall: 0.44, charge: 0.3 },
    talk: { fall: 0.36, charge: 0.38, boost: 0.13 },
  },
  cold: {
    rest: { fall: 0.6, charge: 0.26 },
    talk: { fall: 0.44, charge: 0.36, boost: 0.11 },
  },
  // Deadpan / utterly sincere (Greg)
  deadpan: {
    rest: { fall: 0.45, charge: 0.16 },
    talk: { fall: 0.32, charge: 0.22, boost: 0.18 },
  },
  resigned: {
    rest: { fall: 0.54, hit: 0.18 },
    talk: { fall: 0.36, hit: 0.16, boost: 0.16 },
  },
  // Tense / nervous (Kevin)
  tense: {
    rest: { hit: 0.32, fall: 0.34 },
    talk: { hit: 0.3, fall: 0.3, boost: 0.16 },
  },
  nervous: {
    rest: { hit: 0.36, fall: 0.36 },
    talk: { hit: 0.34, fall: 0.32, boost: 0.15 },
  },
  guilty: {
    rest: { hit: 0.4, fall: 0.38 },
    talk: { hit: 0.35, fall: 0.32, boost: 0.14 },
  },
  shock: {
    rest: { hit: 0.44, fall: 0.28, hop: 0.08 },
    talk: { hit: 0.38, fall: 0.24, boost: 0.14, hop: 0.08 },
  },
  // Graceful aliases for legacy track mood names
  flat: {
    rest: { fall: 0.48, charge: 0.22 },
    talk: { fall: 0.34, charge: 0.32, boost: 0.15 },
  },
  frown: {
    rest: { fall: 0.62, charge: 0.24 },
    talk: { fall: 0.44, charge: 0.34, boost: 0.12 },
  },
  sulk: {
    rest: { fall: 0.56, hit: 0.22 },
    talk: { fall: 0.4, hit: 0.2, boost: 0.14 },
  },
  worry: {
    rest: { hit: 0.38, fall: 0.34 },
    talk: { hit: 0.34, fall: 0.3, boost: 0.14 },
  },
  smug: {
    rest: { charge: 0.42, fall: 0.24 },
    talk: { charge: 0.46, fall: 0.22, boost: 0.14 },
  },
  teeth: {
    rest: { charge: 0.54, fall: 0.32 },
    talk: { charge: 0.58, fall: 0.24, boost: 0.14 },
  },
  grin: {
    rest: { charge: .14, boost: .56 },
    talk: { charge: .18, boost: .67 },
  },
  smile: {
    rest: { fall: 0.36, charge: 0.18 },
    talk: { fall: 0.28, charge: 0.22, boost: 0.16 },
  },
};

const STYLE_DEFAULT_MOOD = {
  stoic: "stoic",
  deadpan: "deadpan",
  nervous: "nervous",
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (x) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

/**
 * Evaluate a single mood preset modulated by speech amplitude and character acting style.
 * @param {string} moodName
 * @param {number} talk
 * @param {"stoic"|"deadpan"|"nervous"} style
 * @returns {Record<typeof SHAPES[number], number>}
 */
function mixCineMood(moodName, talk, style) {
  const fallback = STYLE_DEFAULT_MOOD[style] ?? "stoic";
  const preset = CINE_MOODS[moodName] ?? CINE_MOODS[fallback];
  const k = clamp(talk, 0, 1);
  // Modulate jaw opening subtly — stoic stays tightest, deadpan slightly clearer.
  const talkGain = style === "deadpan" ? 1.0 : style === "nervous" ? 0.92 : 0.85;
  const blend = clamp(k * talkGain, 0, 1);

  /** @type {Record<typeof SHAPES[number], number>} */
  const out = { charge: 0, boost: 0, hop: 0, hit: 0, fall: 0 };
  for (const key of SHAPES) {
    const r = preset.rest[key] ?? 0;
    const tk = preset.talk[key] ?? r;
    out[key] = r + (tk - r) * blend;
  }

  // Enforce strict anti-cartoon ceiling: never flash a round pink-tongue "O" mouth.
  out.hit = 0;
  out.hop = style === "nervous" ? Math.min(MAX_HOP_APERTURE, out.hop) : 0;
  return out;
}

/**
 * Grounded deadpan facial morph evaluator replacing `cupActing.faceAt`.
 * @param {Array<[number, string, number?, number?]> | null | undefined} track
 * @param {number} t Scene time in seconds
 * @param {number} [talk=0] Speech envelope in `[0, 1]`
 * @param {"stoic"|"deadpan"|"nervous"} [style="stoic"]
 * @returns {Record<typeof SHAPES[number], number>}
 */
export function cineFaceAt(track, t, talk = 0, style = "stoic") {
  const defaultMood = STYLE_DEFAULT_MOOD[style] ?? "stoic";
  /** @type {Array<[number, string, number?, number?]>} */
  const rows = Array.isArray(track) && track.length > 0 ? track : [[0, defaultMood]];
  let i = rows.findLastIndex(([at]) => at <= t);
  if (i < 0) i = 0;

  const [at, moodName, blendSec = 0] = rows[i];
  const face = mixCineMood(moodName, talk, style);
  const k = blendSec > 0 && i > 0 ? smoothstep((t - at) / blendSec) : 1;
  if (k < 1) {
    const prev = mixCineMood(rows[i - 1][1], talk, style);
    for (const key of SHAPES) {
      face[key] = prev[key] + (face[key] - prev[key]) * k;
    }
  }

  // Keep total morph sum bounded <= 1 and hop strictly capped.
  face.hop = Math.min(style === "nervous" ? MAX_HOP_APERTURE : 0, face.hop);
  let sum = 0;
  for (const key of SHAPES) sum += face[key];
  if (sum > 1) {
    const inv = 1 / sum;
    for (const key of SHAPES) face[key] *= inv;
  }
  return face;
}
