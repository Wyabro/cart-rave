// Recut Chapter 2 from the original Sound prop reels and opening recordings.
// node scripts/cine/night-foley.mjs [path to the main checkout's .diag-captures]
// Effects only. Voices, music and electronic signals play on their own in game.
import {execFileSync} from "node:child_process";
import {join} from "node:path";
import {nightScenes, nightShots} from "../../src/ui/nightShiftShots.js";
import {zeroToleranceBeats} from "../../src/ui/zeroToleranceShots.js";

const masters = process.argv[2] ?? ".diag-captures";
const rate = 48000, frames = s => Math.round(s*rate);
const sources = new Map();
function read(name) {
  if (!sources.has(name)) {
    const folder = name === "market" ? "ch1film-tape/.diag-captures/foley-early"
      : name === "props" ? "ch1film-vo/.diag-captures/foley-late"
      : "ch1film-main/.diag-captures/source";
    const bytes = execFileSync("ffmpeg", ["-v","error","-i",join(masters,folder,name+".wav"),
      "-ar",String(rate),"-ac","1","-f","f32le","-"], {maxBuffer: 16e6});
    sources.set(name, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length/4));
  }
  return sources.get(name);
}

function render(id) {
  const shots = id === "zeroTolerance" ? zeroToleranceBeats : nightShots(id);
  const length = shots.at(-1).startSec + shots.at(-1).duration;
  const mix = new Float32Array(frames(length));
  const beat = Object.fromEntries(shots.map(s => [s.id, s.startSec]));
  const {tracks, moves} = nightScenes[id] ?? {};
  const end = ([at, duration]) => at + duration;

  // Source in and picture in are seconds. Trim only the tail at the scene cut.
  function cue(name, at, from, seconds, db, speed = 1, attack = .006, release = .04) {
    const dry = read(name), start = frames(at);
    const n = Math.min(frames(seconds), mix.length-start);
    if (!(start >= 0 && n > 0)) throw Error(id+" invalid cue "+name+" at "+at);
    const part = new Float32Array(n);
    let peak = 0;
    for (let i=0, p=frames(from); i<n; i++, p+=speed) {
      const j = Math.floor(p), f = p-j;
      const edge = Math.min(1, i/frames(attack), (n-i)/frames(release));
      part[i] = (dry[j]*(1-f) + dry[j+1]*f)*edge;
      peak = Math.max(peak, Math.abs(part[i]));
    }
    if (!peak) throw Error(id+" bad source trim "+name+" at "+from);
    const gain = 10**(db/20)/peak;
    for (let i=0; i<n; i++) mix[start+i] += gain*part[i];
  }
  const prop = cue.bind(null,"props"), market = cue.bind(null,"market");
  function roll(at, seconds, db, pitch = 1) {
    cue("rolling", at, 1.06, seconds, db, pitch, .08, .15);
    prop(at, .69, seconds, db-5, pitch*.83, .12, .16);
  }
  const follow = ([[at, duration]], db, pitch) => roll(at, duration, db, pitch);
  // cartMoves.bump reaches the end of its stroke two fifths of the way in.
  const bumpTime = ([,at,,span]) => at + .4*span;
  const rattle = (at, db, pitch=1) => cue("cart", at, 6.06, .68, db, pitch);
  const click = (at, db, pitch=1) => prop(at-.03, 13.82, .2, db, pitch);
  const creak = (at, db, pitch=1) => market(at, 48.75, .41, db, pitch);
  function radio(on, off) {
    click(on, -15, 1.12);
    cue("vcr", off-.025, 6.04, .32, -19, 1.38);
  }
  function barrier(hit) {
    market(hit-.47, 24.27, .82, -14, 1.88, .08);
    prop(hit-.025, 52.12, .73, -10, .78);
    rattle(hit+.04, -14, 1.27);
    click(hit+.23, -17, .68);
  }
  // Low wind across the open roof, crossfaded under the cuts.
  for (let at=0; at<length; at+=10)
    cue("room", at, .32, 11, -34, .77, at ? 1 : .08, length-at > 11 ? 1 : .18);

  if (id === "zeroTolerance") {
    const {undercover, blocked, compromised, searchlight, sixteen, lockdown} = beat;
    cue("doors", 0, 1.14, 1.8, -23, 1.31, .22, .45);
    radio(undercover+.05, undercover+2.68);
    cue("doors", undercover+1.17, .76, .95, -16, 1.94);
    roll(undercover+1.84, 1.24, -18, 1.34);
    rattle(blocked+.05, -16, 1.12);
    creak(compromised+.05, -16, .82);
    radio(compromised+.2, compromised+1.95);
    roll(compromised+1.59, 1.82, -16, 1.76);
    market(compromised+1.63, 30.55, 1.62, -20, .7, .11, .19);
    prop(compromised+3.17, 47.08, .57, -14, 1.08);
    roll(searchlight+.08, 1.55, -15, 1.22);
    for (const t of [searchlight+1.17, sixteen+3]) {
      cue("lift", t, .86, .51, -21, 1.67, .04);
      click(t+.52, -17, .8);
    }
    cue("vcr", sixteen, .68, .41, -16);
    roll(sixteen+2.83, .78, -21);
    barrier(lockdown+.6);
    roll(lockdown+.66, 1.36, -17, 1.61);
    radio(lockdown+1.72, lockdown+2.4);
  }

  if (id === "enhance") {
    cue("vcr", 0, .18, 1.89, -17, 1.14);
    // Each press bottoms out a little harder. The fourth jolt is the CRT itself.
    for (const [i, [t]] of tracks.picture.entries()) {
      roll(t-.43, .45, -17, 1.75);
      click(t, -11, .88);
      prop(t-.024, 49.13, .63, -14+i*2, 1.04-.14*i);
      rattle(t+.035, -17+i*2, 1.25-.16*i);
    }
    const collapse = tracks.jolt.at(-2)[0];
    follow(tracks.recoil, -18, 1.2);
    creak(collapse-.49, -13, .67);
    cue("smash", collapse-.14, .84, 1.57, -11, .93, .01, .26);
    prop(collapse-.03, 52.12, .94, -10, .59);
    cue("vcr", collapse+.61, 5.15, .55, -15, .72);
  }

  if (id === "binder") {
    const flap = tracks.up[0][0];
    follow(tracks.enter, -15, 1.38);
    cue("paper", flap-.13, 1.14, .48, -14, 1.34);
    prop(end(tracks.up[0])-.03, 50.55, .5, -13, 1.32);
    for (const [t] of tracks.clock) cue("vcr", t-.022, 1.70, .2, -16, 1.2);
    follow(tracks.close, -21, .88);
    creak(beat.answer+.12, -17);
    follow(tracks.back, -14, 1.83);
    cue("photo", tracks.zoom[0][0]-.04, .23, .53, -12, 1.13);
    follow(tracks.chase, -12, 2.16);
    rattle(tracks.chase[0][0]+.17, -15, 1.55);
  }

  if (id === "motionSensor") {
    cue("vcr", .1, .65, .46, -16);
    // Two squeaks, from opposite sides of the interrogation.
    for (const [i, [t]] of [tracks.inch[0], tracks.creep[0]].entries())
      market(t-.025, 33.97, .37, -11, i ? .72 : 1.06);
    for (const [t] of [tracks.swivel[0], tracks.accuse[0]]) {
      cue("lift", t, .89, .34, -19, 2.16);
      click(t+.31, -16, 1.25);
    }
    follow(tracks.charge, -14, 1.62);
    rattle(end(tracks.charge[0]), -13, 1.32);
    creak(beat.caught+.08, -16, .76);
  }

  if (id === "stakeout") {
    follow(tracks.arrive, -17, 1.21);
    cue("paper", beat.eagle, 1.1, .51, -18);
    radio(tracks.radio[0][0], tracks.radio[1][0]);
    // The felt strip peels loose and drops into the box. Its replacement snaps on.
    prop(tracks.drop[0][0], 33.4, .43, -16, .84);
    prop(end(tracks.drop[0])-.04, 47.06, .53, -16, 1.07);
    cue("paper", tracks.swap[0][0], 1.21, .36, -17, 1.18);
    prop(end(tracks.swap[0])-.02, 16.42, .37, -13, 1.17);
    for (const [i,[at,d]] of tracks.sneak.entries()) {
      market(at, 30.47+.68*i, d+.06, -14-i, .81-.08*i, .03, .08);
      prop(at, .57+.36*i, d+.04, -18-i, 1.53);
    }
  }

  if (id === "lockdown") {
    cue("paper", beat.peel, 1.14, .68, -17, .79);
    for (const [i,[t]] of tracks.count.slice(0,3).entries())
      prop(t+.07, 34.26, .23, -15, .86+.15*i);
    follow(tracks.approach, -19, 1.16);
    barrier(end(tracks.barrier[0]));
    for (const [i,bump] of moves.greg.filter(m=>m[0]==="bump").entries()) {
      const hit = bumpTime(bump);
      prop(hit-.03, 50.55, .47, -13, 1.1-.15*i);
      cue("cart", hit, 6.07, .41, -19-i, 1.6-.14*i);
    }
  }

  if (id === "arrest" || id === "arrestAgain") {
    if (id === "arrest") {
      click(.1, -15);
      const hit = bumpTime(moves.earl.find(m=>m[0]==="bump"));
      roll(hit-.2, .25, -17, 1.4);
      cue("cart", hit-.04, 4.3, .67, -14, .87);
      for (const name of ["player","kevin"]) {
        const [,at] = moves[name].find(m=>m[0]==="flinch");
        roll(at, .39, -17, 1.46);
      }
      creak(beat.lineup+.27, -18);
      prop(beat.yes+.29, 47.1, .37, -16, .85);
    } else creak(.25, -19);
    follow(tracks.step, -14, 1.5);
    rattle(end(tracks.step[0]), -11);
  }

  if (id === "codeBrown") {
    const plates = end(tracks.open[0]), unlock = end(tracks.open.at(-1));
    market(plates-.41, 24.32, .67, -11, 1.94);
    cue("cart", plates-.08, 3.12, .64, -12, 1.22);
    prop(plates+.12, 52.11, .71, -11, .89);
    cue("lift", beat.stuck+.06, .92, .54, -16, 1.6);
    prop(beat.stuck+.49, 19.26, .89, -14, .95);
    rattle(unlock-.5, -16, 1.07);
    market(unlock-.11, 38.74, .84, -11, 1.26);
    click(unlock+.22, -16, .68);
    const [t, span] = tracks.door[0];
    prop(t, 4.83, span+.17, -13, 1.48/span);
    market(beat.leave, 42.3, length-beat.leave, -23, .87, .28, .42);
  }

  if (id === "earlLoss") {
    follow(tracks.out, -14, 1.21);
    barrier(end(tracks.barrier[0]));
    follow(tracks.off, -20, 1.3);
  }

  if (id === "earlVictory") {
    cue("lift", .02, 4.93, .88, -15, .96);
    cue("cart", tracks.open[0][0], 5.49, .89, -13, 1.22);
    prop(end(tracks.open.at(-1))-.04, 49.12, .57, -11, .72);
    const stand = tracks.sag[1][0], drop = end(tracks.sag[2]);
    creak(stand, -13, .77);
    market(drop-.11, 38.75, .84, -12, 1.28);
    rattle(drop, -13, 1.09);
    follow(tracks.near, -19, .89);
    follow(tracks.leave, -14, 1.18);
    follow(tracks.join, -16, .84);
    creak(end(tracks.join[0]), -15, .62);
  }

  if (id === "paperTrail") {
    cue("vcr", 0, .18, 1.76, -17, 1.1);
    cue("vcr", tracks.out[0][0]-.04, 5.16, .61, -16, .85);
    follow(tracks.back, -19);
    const [scan, d] = tracks.copy[0];
    cue("printer", scan, .94, d, -12, 1.61/d);
    prop(scan, 37, d, -16, 2.32/d);
    const [eject] = tracks.page[0];
    cue("paper", eject, 1.18, .61, -13, 1.17);
    click(eject+.41, -17);
    creak(tracks.sit[0][0], -18, .8);
    prop(beat.roster+.25, 43.71, .19, -20);
  }
  if (id === "stakeout" || id === "paperTrail") {
    // One tug heard twice. A low motor under the cascade of loose wheels.
    const [t, d] = tracks.tug[0];
    market(t, 41.2, d, -19, 1.11, .29, .23);
    roll(t, d, -17, 3.65/d);
    for (let i=0; i<6; i++) rattle(t+d*(.13+i*.135), -22, 1.23+.04*i);
  }
  if (id === "nightTravel") {
    cue("doors", 0, .74, .72, -15, 1.8);
    follow(tracks.roll, -13, 1.43);
    rattle(.72, -15);
  }
  const trim = id === "nightTravel" ? -1 : 2.1;
  execFileSync("ffmpeg", ["-v","error","-y","-f","f32le","-ar",String(rate),"-ac","1","-i","-",
    "-af","highpass=f=42,lowpass=f=14500,volume="+trim+"dB,alimiter=limit=.36:attack=2:release=60:level=0:latency=1",
    "-c:a","libopus","-b:a","96k","public/sounds/cup/UB-"+id+"-effects.opus"], {input: Buffer.from(mix.buffer)});
  console.log(id, length.toFixed(3));
}

for (const id of ["zeroTolerance", ...Object.keys(nightScenes)]) render(id);
