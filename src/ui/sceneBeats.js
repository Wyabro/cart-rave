// Writes a scene as a list of beats: say this, hold, react, cut. Every time
// inside a beat counts from the start of that beat, and `end` is the moment its
// line finishes. Stretch one beat, or record a longer take, and the rest of the
// scene moves along.

/**
 * @typedef {{line?:[string,number,number], hold?:number, seconds?:number, camera:number[]} & Record<string,any>} BeatPlan
 * `line` is [voice file, second it starts, length of the take]. `hold` is the
 * pause after it. A beat without a line gives its `seconds`.
 * @typedef {(end:number)=>{tracks?:Record<string,any[]>, moves?:Record<string,any[]>, faces?:Record<string,any[]>, fx?:any[]}} Action
 */

/** Turns [[id, plan, action], ...] into the scene times the director reads. */
export function layoutBeats(/** @type {Array<[string, BeatPlan, Action?]>} */ plans) {
  const out = { beats: [], tracks: {}, moves: {}, faces: {} };
  let start = 0;
  for (const [id, plan, action] of plans) {
    const { line, hold = 0, seconds, ...rest } = plan;
    const end = line ? line[1]+line[2] : 0;
    const { fx = [], ...timed } = action?.(end) ?? {};
    const duration = round(seconds ?? end+hold);
    out.beats.push({ id, duration, line: line?.[0] ?? "", at: line?.[1] ?? 0, title: "", fx, ...rest });
    for (const [kind, rows] of Object.entries(timed)) for (const [key, list] of Object.entries(rows)) {
      // A move starts with its name. A track or a face starts with its time.
      const n = kind === "moves" ? 1 : 0;
      (out[kind][key] ??= []).push(...list.map(row => row.map((v, i) => i === n ? round(start+v) : v)));
    }
    start = round(start+duration);
  }
  return out;
}

const round = x => Number(x.toFixed(3));
