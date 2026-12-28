// Chapter 2's two dry officer dialogue reels. Only the individual Opus cues ship.
// node scripts/cine/night-officer-voices.mjs <directory containing earl.wav and greg.wav>
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { nightShiftLines } from "../../src/ui/nightShiftShots.js";
import { zeroToleranceLines } from "../../src/ui/zeroToleranceShots.js";

const root = process.argv[2] ?? ".diag-captures/officers";
const expected = new Set(Object.keys({ ...zeroToleranceLines, ...nightShiftLines })
  .filter(id => /_(EARL|GREG)_/.test(id)));

// In and out seconds include the first consonant and a short room tail.
// The two sentences in Earl's last line are separated by a long gap.
const cuts = [
  ["UB01_EARL_01", .49, 2.76],
  ["UB01_EARL_02", 3.58, 7.58],
  ["UB02_EARL_01", 8.565, 10.535],
  ["UB02_EARL_02", 11.4, 12.27],
  ["UB02_EARL_03", 13.29, 15.3],
  ["UB03_EARL_01", 16.25, 18.75],
  ["UB04_EARL_01", 19.69, 21.63],
  ["UB04_EARL_02", 22.61, 24.02],
  ["UB06_EARL_01", 25.03, 26.06],
  ["UB06_EARL_02", 27.1, 28.96],
  ["UB06_EARL_03", 29.9, 31.37],
  ["UB07_EARL_01", 32.49, 34.41],
  ["UB07_EARL_02", 35.43, 37.6],
  ["UB07_EARL_03", 38.57, 40.77],
  ["UB07_EARL_04", 41.71, 43.79],
  ["UB08_EARL_01", 44.695, 45.645],
  ["UB08_EARL_02", 46.75, 49.59],
  ["UB09_EARL_01", 50.61, 53.19],
  ["UB10_EARL_01", 54.26, 57.36],

  ["UB01_GREG_01", .5, 2.83],
  ["UB01_GREG_02", 3.9, 6.02],
  ["UB05_GREG_01", 7.19, 11.06],
  ["UB05_GREG_02", 12.155, 13.825],
  ["UB06_GREG_01", 14.92, 16.34],
  ["UB07_GREG_01", 17.46, 18.06],
  ["UB08_GREG_01", 19.07, 20.66],
];

for (const [id, start, end] of cuts) {
  if (!expected.delete(id)) throw Error("Unrecognized or repeated cue " + id);
  const actor = id.split("_")[1].toLowerCase();
  const trim = (a, b) => "[0:a]atrim=" + a + ":" + b + ",asetpts=PTS-STARTPTS";
  // Keep the breath across the beat before "Fifteen minutes."
  let filter = id === "UB10_EARL_01"
    ? trim(start, 55.58) + "[a];" + trim(55.98, end) + "[b];[a][b]acrossfade=d=0.02"
    : trim(start, end);
  filter += ",aformat=channel_layouts=mono,highpass=f=68";
  // Match the brighter evidence reads to the patrol reel. Keep their timing.
  if (id.startsWith("UB06_EARL") || id === "UB07_EARL_04") {
    filter += ",asetrate=45000,aresample=48000,atempo=1.066667,bass=g=2:f=190,treble=g=1.5:f=4800";
  }
  const level = id.startsWith("UB01_GREG") || id === "UB10_EARL_01" ? -19 : -17;
  filter += ",loudnorm=I=" + level + ":LRA=7:TP=-1,aresample=48000,alimiter=limit=0.7:release=30:latency=1:level=0," +
    "afade=t=in:d=0.007,areverse,afade=t=in:d=0.023,areverse";
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(root, actor + ".wav"),
    "-filter_complex", filter, "-ar", "48000", "-ac", "1", "-c:a", "libopus", "-b:a", "96k",
    join("public/sounds/cup", id + ".opus")]);
}
if (expected.size) throw Error("Missing cues " + [...expected].join(", "));
