// Recut Scenes 6–10 from the private 54s Sound Foley reel (props.wav) and
// dry effects from the opening. Times refer to the picture edit in seconds.
// node scripts/cine/late-foley.mjs <directory of local WAVs>
import {execFileSync} from "node:child_process";
import {join} from "node:path";

const root = process.argv[2] || ".diag-captures/foley-late";
const rate = 48000;
const frames = t => Math.round(t * rate);
const sources = new Map();

function read(name) {
  if (!sources.has(name)) {
    const bytes = execFileSync("ffmpeg", ["-v", "error", "-i", join(root, name + ".wav"),
      "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], {maxBuffer: 16e6});
    sources.set(name, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4));
  }
  return sources.get(name);
}

// Trim, pitch and fade each sound before setting the peak in dBFS.
function track(id, seconds) {
  const out = new Float32Array(frames(seconds));
  function cue(source, at, from, length, db, speed = 1, attack = .008, release = .04) {
    const dry = read(source), part = new Float32Array(frames(length));
    const start = frames(at);
    let peak = 0;
    for (let i = 0; i < part.length; i++) {
      const pos = frames(from) + i * speed;
      const n = Math.floor(pos), f = pos - n;
      const fade = Math.min(1, i / frames(attack), (part.length - i) / frames(release));
      part[i] = (dry[n] * (1 - f) + dry[n + 1] * f) * fade;
      peak = Math.max(peak, Math.abs(part[i]));
    }
    if (!peak || start + part.length > out.length) throw Error("Invalid trim in " + id + " at " + at);
    const gain = 10 ** (db / 20) / peak;
    for (let i = 0; i < part.length; i++) out[start + i] += gain * part[i];
  }
  function save(trim) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(rate), "-ac", "1", "-i", "-",
      "-af", `highpass=f=38,volume=${trim}dB,alimiter=limit=0.37:attack=3:release=60:level=false:latency=true`, "-c:a", "libopus", "-b:a", "96k", "public/sounds/cup/" + id + "-effects.opus"],
      {input: Buffer.from(out.buffer)});
  }
  return {cue, prop: cue.bind(null, "props"), save};
}

{
  const {cue, prop, save} = track("lift", 27.6);
  // Board, brake to a stop and seal the cab. Each cart settles separately.
  cue("rolling", .02, .78, 2.23, -15, 1.75, .09, .27);
  prop(.19, .21, 1.98, -18, 1.19, .11, .21);
  cue("cart", 1.1, 6.03, .86, -21, 1.25);
  prop(1.88, 4.81, 1.18, -16, 1.74);
  cue("doors", 1.94, 3.46, 1.05, -14, 2.39);
  prop(2.82, 8.06, 2.47, -26, 1.1, .11, .29);
  cue("room", 3.05, .17, 13.15, -34, .89, .7, .1);
  // Two different switches, plus a tiny identical ratchet in both pairs of glasses.
  cue("rolling", 5.01, 1.3, .36, -23, 1.18);
  prop(5.32, 13.82, .29, -14, .79);
  prop(5.67, 13.02, .22, -22, 1.22);
  cue("rolling", 8.41, 2.27, .81, -18, 1.2, .08, .17);
  for (const t of [11.67, 12.23]) {
    prop(t, 40.52, .18, -19, 1.38);
    prop(t + .29, 13.82, .13, -23, 1.52);
  }
  prop(14.71, 8.85, 1.49, -21, 1.33, .8);
  prop(16.2, 11.21, 1.13, -11, .86);
  prop(16.2, 49.11, .83, -14, .51);
  cue("cart", 16.32, 6.06, .87, -13, .93);
  // Leave clear air after the doors open until the green button bottoms out.
  cue("doors", 18, .65, 1.04, -18, 1.94, .06, .16);
  prop(18.04, 5.07, .93, -23, 1.1, .1, .2);
  prop(20.95, 13.03, .29, -10, .84);
  prop(21.32, 4.82, 1.49, -11, 1.25);
  cue("doors", 21.54, 3.8, 1.03, -17, 1.72);
  prop(22.63, 8.03, 2.25, -25, 1.25, .19, .28);
  // A splintering transient over two low, stretched impacts for the double lightning flash.
  prop(25.1, 27.44, 2.21, -15, .28, .012, .97);
  cue("smash", 25.12, .925, 2.39, -12, .29, .022, 1.21);
  prop(25.13, 52.1, 2.45, -9, .32, .015, .9);
  prop(25.45, 49.12, 1.91, -13, .51);
  save(1.4);
}

{
  const {cue, prop, save} = track("refreshments", 12);
  cue("room", 0, .48, 12, -34, 1, .08, .34);
  prop(.01, 4.84, .82, -18, 1.58, .035, .16);
  cue("doors", .04, .75, .89, -16, 2.12, .04, .14);
  cue("rolling", 4.04, 1.02, 2.14, -21, 1.82, .08, .58);
  cue("rolling", 5, 1.32, 1.8, -13, 1.99, .12, .15);
  prop(5, .25, 1.8, -16, 1.39, .24, .15);
  // The full tray tilts and recovers. Match cut to the single upside-down cup.
  prop(5.22, 47.12, .57, -18, 1.44);
  cue("paper", 5.18, 1.1, .51, -21, 1.46);
  prop(6.812, 16.42, .49, -11, .82);
  prop(8.36, 35.34, .22, -21, 1.45);
  cue("rolling", 10.65, 1.78, 1.35, -16, 1.72, .12, .17);
  prop(10.72, 1.21, 1.23, -22, 1.21, .08, .23);
  save(2.6);
}

{
  const {cue, prop, save} = track("dennis", 24);
  cue("room", 0, .2, 9, -34, 1, .1, .12);
  cue("rolling", .01, 1.2, .99, -15, 1.86, .09, .28);
  cue("cart", .88, 6.6, .61, -19, 1.11);
  cue("paper", 4.81, .88, .64, -13, 1.38);
  // Two banana bites with secondary, quieter jaw closures, then the gulp and peel.
  prop(5.99, 22.34, .24, -13, 1.35);
  prop(6.07, 27.49, .19, -17, 1.31);
  prop(6.25, 28.21, .13, -21, 1.53);
  prop(6.87, 23.51, .23, -12, .87);
  prop(6.92, 27.57, .18, -18, 1.57);
  prop(7.09, 28.19, .18, -21, 1.27);
  prop(7.53, 16.38, .32, -18, .49);
  cue("paper", 8.57, 1.09, .4, -18, 1.78);
  prop(8.785, 47.12, .21, -15, .97);
  // Let the fanfare cut to silence. Only Gary's glasses move.
  prop(10.5, 35.37, .39, -18, .67);
  prop(10.91, 13.82, .15, -23, 1.09);
  cue("rolling", 13.12, 2.18, .59, -17, 1.16);
  cue("paper", 13.21, .95, .63, -15, 1.21);
  prop(13.75, 47.12, .26, -19, .73);
  cue("rolling", 18.12, 2.49, .54, -17, .94);
  for (const t of [18.91, 19.24]) prop(t, 44.4, .11, -24, 1.58);
  // Tension, three splinter layers at 20.45, then two loose clips and Kevin's retreat.
  prop(19.45, 26.21, 1.07, -17, .93, .16, .05);
  prop(20.444, 27.45, .81, -10, 1.19, .003, .14);
  prop(20.435, 52.12, .8, -10, .72);
  prop(20.44, 23.53, .34, -9, .73, .002);
  cue("cart", 20.64, 6.15, .64, -15, 1.22);
  cue("rolling", 21.5, 1.14, .94, -13, 2.45, .08, .06);
  prop(21.61, 1.02, .83, -17, 2.27);
  prop(22.45, 49.13, 1.48, -11, .47);
  save(3.5);
}

{
  // The review edit includes all losses and the retry. Each cut stands alone.
  const {cue, prop, save} = track("manager", 37.35);
  prop(.16, 13.82, .33, -13, .67);
  prop(.23, 8.12, 2.99, -21, 1.02, .21, .34);
  cue("lift", .73, .68, 2.14, -24, 1.43, .15, .09);
  prop(2.8, 50.55, .76, -15, .88);
  cue("cart", 2.94, 6.62, .47, -21, 1.11);
  cue("room", 5.5, .13, 4.9, -36, 1, .17, .28);
  cue("rolling", 5.58, 1.16, .53, -22, .77);
  prop(10.82, 33.41, .39, -17, .82);
  prop(11.2, 35.38, .33, -15, .98);
  prop(11.48, 34.28, .14, -22, 1.2);
  // Rattling metal shutter, rebound, then lights out and the clock.
  prop(13.42, 4.84, 1.12, -12, 1.83);
  prop(13.4, .18, .81, -14, 1.62, .13, .06);
  cue("cart", 13.5, 6.04, .76, -17, 1.12);
  prop(14.19, 52.12, .75, -11, .72);
  prop(14.46, 35.41, .28, -20, .89);
  prop(16.5, 13.02, .37, -15, .75);
  for (const t of [16.88, 17.88, 18.88]) {
    prop(t, 43.7, .18, -20, .83);
    prop(t, 34.56, .16, -23, .89);
  }
  cue("rolling", 19.46, 1.77, .72, -18, 1.45, .08, .13);
  prop(20.13, 47.11, .23, -19, .78);
  // Four uneven rolls slowing into the tire. Leave "That was organic" alone.
  for (const [t, pitch] of [[22.49, 1.2], [22.74, 1.1], [23.14, 1], [23.62, .88]]) {
    prop(t - .02, 47.13, .15, -18, pitch);
  }
  prop(23.76, 34.27, .44, -19, .44);
  prop(23.72, 47.26, .26, -14, .63, .008, .08);
  cue("printer", 27.49, .95, 1.47, -15, 1.12);
  prop(27.5, 37.17, 1.46, -17, 1.68, .05, .13);
  prop(28.93, 13.82, .19, -16);
  // Choir cuts on the release. The little badge rings against the brass one.
  prop(31.11, 41.41, .27, -18, .86);
  cue("cart", 31.34, 3.1, .58, -11, 1.31);
  prop(31.4, 50.56, .41, -15, 1.38);
  cue("paper", 33.66, .8, .97, -15, 1.12);
  prop(33.7, 37.23, .88, -20, 1.2);
  cue("rolling", 34.52, 1.09, 2.8, -22, 1.21, .25, .16);
  cue("paper", 35.73, 2.07, .92, -13, 1.51);
  prop(36.31, 49.11, .79, -12, .88);
  prop(36.43, 34.28, .28, -20, .81);
  save(4.6);
}

{
  const {cue, prop, save} = track("late", 10);
  cue("room", 0, 1.03, 9.96, -35, 1.11, .13, .17);
  prop(.47, 50.54, .75, -12, .77);
  cue("cart", .435, 4.32, .62, -14, 1.11);
  prop(.69, 47.1, .52, -21, 1.32);
  cue("printer", 4.04, 2.67, .86, -13, .96);
  prop(4.07, 37.15, .8, -18, 1.75);
  prop(4.87, 13.8, .23, -17, 1.2);
  for (const t of [6.82, 7.82, 8.82]) {
    prop(t, 43.71, .19, t > 8 ? -15 : -21, 1.08);
    prop(t, 34.56, .16, -22, .9);
  }
  cue("rolling", 7.11, 1.82, .71, -18, .84, .06, .12);
  cue("cart", 7.48, 6.66, .39, -22, 1.18);
  prop(8.842, 13.82, .24, -15, .73);
  // A short servo chirp into the security camera's hard stop.
  cue("lift", 9.36, .85, .57, -19, 1.82, .035, .043);
  prop(9.38, 37.1, .53, -21, 1.98);
  prop(9.868, 13.81, .132, -12, 1.09);
  save(6.6);
}
