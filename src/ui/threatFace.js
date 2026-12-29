const SHAPES = /** @type {const} */ (["charge", "boost", "hop", "hit", "fall"]);
const MAX_HOP_APERTURE = 0.08;
/**
 * Grounded rest & speech morph-target mixes.
 * Zero cartoon pink-tongue "O" mouths (`hop` capped strictly <= 0.08 even on shock).
 * @type {Record<string, { rest: Partial<Record<typeof SHAPES[number], number>>, talk: Partial<Record<typeof SHAPES[number], number>> }>}
 */
export const CINE_MOODS = {
  smile: { rest:{}, talk:{boost:.95} },
  grin:  { rest:{boost:.6}, talk:{boost:1} },
  smug:  { rest:{charge:.7}, talk:{boost:.85,charge:.1} },
  teeth: { rest:{charge:.96}, talk:{charge:.34,boost:.64} },
  shock: { rest:{boost:.16,fall:.58,hop:.08}, talk:{boost:.84,fall:.08,hop:.08} },
  worry: { rest:{fall:.68,charge:.17}, talk:{boost:.68,fall:.27} },
  frown: { rest:{fall:.76}, talk:{boost:.74,fall:.22} },
  flat:  { rest:{fall:.5}, talk:{boost:.72,fall:.22} },
  sulk:  { rest:{fall:.76}, talk:{boost:.72,fall:.24} },
  glare: { rest:{charge:.12,fall:.55}, talk:{charge:.08,boost:.84,fall:.08} },
  stern: { rest:{charge:.52,fall:.4}, talk:{charge:.35,boost:.61} },
};

const STYLE_DEFAULT_MOOD = {
  stoic: "stern",
  deadpan: "flat",
  nervous: "worry",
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
  const fallback = STYLE_DEFAULT_MOOD[style] ?? "stern";
  const preset = CINE_MOODS[moodName] ?? CINE_MOODS[fallback];
  const k = clamp(talk, 0, 1);
  // Modulate jaw opening subtly — stoic stays tightest, deadpan slightly clearer.
  const talkGain = style === "deadpan" ? 1.0 : style === "nervous" ? 0.92 : 0.9;
  const blend = clamp(k * talkGain, 0, 1);

  /** @type {Record<typeof SHAPES[number], number>} */
  const out = { charge: 0, boost: 0, hop: 0, hit: 0, fall: 0 };
  for (const key of SHAPES) {
    const r = preset.rest[key] ?? 0;
    const tk = preset.talk[key] ?? 0;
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
  const defaultMood = STYLE_DEFAULT_MOOD[style] ?? "stern";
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
