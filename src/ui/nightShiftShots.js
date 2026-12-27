// Direction for Chapter 2 after the opening. Each scene is a beat table, a few
// eased controls and the blocking they drive. Everything is a function of
// scene time, so a seek, a replay and an export draw the same frame.
import { gsap } from "gsap";
import { creep } from "./cupActing.js";
import { applyMoves } from "./cartMoves.js";
import { layoutBeats } from "./sceneBeats.js";

export const nightShiftLines = {
  UB02_EARL_01: "Camera four. Enhance.",
  UB02_EARL_02: "Enhance.",
  UB02_KEVIN_01: "That's my good side.",
  UB02_EARL_03: "There. Sixteen minutes.",
  UB03_GARY_01: "I have been reassigned.",
  UB03_EARL_01: "Sixteen minutes. He never blinks.",
  UB03_GARY_02: "What was he eating?",
  UB03_KEVIN_01: "Nothing with a sticker.",
  UB04_EARL_01: "Nobody moves without a permit.",
  UB04_EARL_02: "Suspect is rolling!",
  UB04_KAREN_01: "He also breathed.",
  UB05_GREG_01: "Eagle One, the suspect is looking directly at me. Over.",
  UB05_GREG_02: "Switching to the backup.",
  UB06_EARL_01: "Exhibit B.",
  UB06_GARY_01: "That is not one of mine.",
  UB06_EARL_02: "Then someone brought it in.",
  UB06_EARL_03: "Lock down the roof!",
  UB06_GREG_01: "I'm on the wrong side.",
  UB07_EARL_01: "This is an active investigation.",
  UB07_EARL_02: "And you are all interfering with it.",
  UB07_EARL_03: "You're under arrest. All of you.",
  UB07_GREG_01: "Me too?",
  UB07_EARL_04: "Again? The charges stand.",
  UB08_EARL_01: "Code Brown.",
  UB08_GREG_01: "Good luck, everyone.",
  UB08_EARL_02: "You have been asked to leave the premises.",
  UB09_EARL_01: "You may appeal in sixteen business days.",
  UB10_EARL_01: "I need to sit down. Fifteen minutes.",
  UB10_KEVIN_01: "Take sixteen.",
  UB11_KAREN_01: "Twelve carts went in.",
  UB11_KAREN_02: "None came out.",
  UB11_GARY_01: "I have been investigating the wrong banana.",
};

const PI = Math.PI;
// [x, y, z, target x, y, z, field of view]. `sharp` is half the depth that
// stays in focus around the target. Leave it out to keep the whole frame sharp.
// `quiet` drops the music for the shot, so a pause reads as a pause.
// A move settles on its second mark, then holds. Inserts are hard cuts inside
// a line or sound cue, so they cannot restart either. Times are beat-relative.
/** @typedef {{id:string, duration:number, camera:number[], line:string, at:number, title:string, fx:Array<Array<string|number>>, sharp?:number, push?:number, quiet?:boolean, move?:[number,number,number[]], insert?:[number,number,number[],number]}} NightBeat */
/** @type {(id:string, duration:number, camera:number[], options?:Partial<NightBeat>) => NightBeat} */
const beat = (id, duration, camera, options = {}) => ({ id, duration, camera, line: "", at: 0, title: "", fx: [], ...options });
const say = (line, at = .3) => ({ line, at });
// Sound effects. A tone falls or rises to `end`. A scrape is filtered noise.
const tone = (at, hz, seconds, level, end = hz) => ["tone", at, hz, seconds, level, end];
const scrape = (at, seconds, level, damping) => ["scrape", at, seconds, level, damping];
const thud = at => [tone(at, 138, .32, .2, 36), scrape(at, .16, .22, .45)];
const siren = at => [0, .32, .64].map((d, i) => tone(at + d, i % 2 ? 620 : 880, .26, .07, i % 2 ? 600 : 860));
const relay = at => [tone(at, 1480, .05, .07, 620), scrape(at, .07, .08, .35)];

const TUBE = [0, 2.3, -1.15, 0, 2.3, -4.2, 43], GARY = [-.68, 1.55, -3.96, -1.75, 1.12, -2.15, 47];
// The binder scene in beats. Take lengths are the current voice files.
const binderBeats = layoutBeats([
  ["reassigned", { camera: [.95, 1.95, 2.9, -2.05, 1.36, -1.5, 43], move: [0, 2, [.2, 1.49, 2.4, -2.39, 1.14, -1.62, 37]], sharp: 1.6, line: ["UB03_GARY_01", 2.1, 1.18], hold: 1.12 }, end => ({
    tracks: { enter: [[0, 1.3, 1, "power2.out"]] },
    moves: { gary: [["sink", end+.2, .09, .9]] },
    faces: { gary: [[0, "sulk"]], earl: [[0, "flat"]], kevin: [[0, "smile"]], player: [[0, "flat"]] },
    fx: [scrape(.1, 1.2, .1, .9), tone(1.2, 126, .16, .08, 52), tone(end+.3, 330, .6, .025, 190)],
  })],
  ["binder", { camera: [.25, 1.46, -1.62, -1.35, 1.12, -1.62, 38], seconds: 2.5, sharp: .8 }, () => ({
    tracks: { up: [[.45, .35, 1, "back.out(2)"], [2.49, .01, 0, "none"]] },
    faces: { gary: [[.55, "smug", .2]] },
    fx: [scrape(.25, .25, .09, .6), ...thud(.5)],
  })],
  // The clock jumps. Kevin does not.
  ["still", { camera: TUBE, line: ["UB03_EARL_01", 3.2, 2.55], hold: .4 }, () => ({
    tracks: { clock: [[.7, .01, 1, "none"], [1.5, .01, 2, "none"], [2.3, .01, 3, "none"]], here: [[3, .01, 1, "none"]] },
    fx: [.7, 1.5, 2.3].flatMap(relay),
  })],
  ["question", { camera: GARY, line: ["UB03_GARY_02", 2.1, .94], hold: .96, sharp: 1.3, push: .1 }, end => ({
    tracks: { close: [[0, 1.5, 1]] },
    moves: { gary: [["nod", end-.65, .05, .7]] },
    faces: { gary: [[0, "glare", .4]] },
  })],
  ["answer", { camera: [2.6, 1.5, -2.85, 3.05, 1.2, .3, 41], move: [.45, 2.8, [2.96, 1.31, -2.5, 2.8, 1.22, .3, 39]], line: ["UB03_KEVIN_01", 3, .85], hold: 1.75, quiet: true, sharp: 1.45 }, end => ({
    tracks: { back: [[end+.35, 1.4, 1, "power2.in"]] },
    moves: {
      kevin: [["hop", .3, .14], ["eye", 1, -.42, .55], ["eye", 1.85, .42, .5], ["tremble", 1.4, .017, 2.6]],
      player: [["look", .6, .55, 3.4]],
    },
    faces: { kevin: [[.3, "shock", .08], [1.1, "worry", .3], [end+.15, "grin", .15], [end+1, "worry", .3]], player: [[1.2, "smug", .4]] },
    fx: [tone(.35, 1500, .12, .05, 1900), tone(end+.4, 1700, .16, .05, 2300), scrape(end+.45, 1.1, .05, .9)],
  })],
  ["lunch", { camera: TUBE, seconds: 2.7, quiet: true }, () => ({
    tracks: { zoom: [[.2, .01, 1, "none"]] },
    fx: [...relay(.2), tone(.7, 311, 1.2, .045, 294)],
  })],
  ["pursuit", { camera: GARY, seconds: 2.9, title: "NIGHT SHIFT", sharp: 1.4 }, () => ({
    tracks: { chase: [[2, .9, 1, "power3.in"]] },
    moves: { gary: [["look", .6, -.6, 4], ["tremble", 1, .012, 1]] },
    faces: { gary: [[1, "teeth", .3]] },
    fx: [scrape(2.1, .7, .13, .8)],
  })],
]);

/**
 * @typedef {{cast:string[], props?:string[], beats:NightBeat[], music?:[string,number],
 *   tracks?:Record<string,Array<[number,number,number,string?]>>, start?:Record<string,number>,
 *   moves?:Record<string,import("./cartMoves.js").Move[]>, faces?:Record<string,any[]>, screen?:(c:Record<string,number>)=>string, blocking:(c:Record<string,number>)=>Record<string,number[]>}} NightScene
 */
/** @type {Record<string,NightScene>} */
export const nightScenes = {
  // Match 1. The better the equipment, the worse the picture. He operates it
  // with his bumper.
  enhance: {
    cast: ["earl", "kevin", "karen", "player"], props: ["monitor"], music: ["night", 0],
    beats: [
      beat("footage", 4.2, [-.2, 3.15, 4.4, 0, 1.9, -4.2, 36], { ...say("UB02_EARL_01", .6), move: [0, 2.8, [.4, 3.28, 3.55, .12, 1.86, -4.2, 35]], fx: [tone(.05, 84, 3, .03, 96), ...relay(.2), scrape(3, .35, .05, .85), ...thud(3.58)] }),
      beat("worse", 3, [-.2, 3.1, 2.6, .1, 1.95, -4.2, 37], { ...say("UB02_EARL_02", .75), insert: [1.18, 2.32, [3.96, .65, -3.09, 1.82, .53, -3.37, 41], .87], fx: [scrape(1.45, .35, .05, .85), ...thud(1.98), tone(2.02, 310, .3, .07, 520)] }),
      beat("worst", 3.8, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { quiet: true, fx: [...thud(.55), tone(.6, 210, .4, .08, 130), tone(2.3, 240, .7, .035, 175)] }),
      beat("goodSide", 3.4, [-.25, 1.5, -3.75, -.72, 1.24, -.9, 40], { ...say("UB02_KEVIN_01", 1.65), quiet: true, sharp: 1.5, push: .06 }),
      beat("sixteen", 4.8, [.29, 1.5, -3.9, 1.58, 1.29, -1.7, 47], { ...say("UB02_EARL_03", 1.7), sharp: 1.6, push: .05 }),
      beat("reaction", 2.6, [-2.05, 1.55, -3.75, -2.75, 1.1, -.5, 42], { quiet: true, sharp: 1.8 }),
      beat("warranty", 3.2, [-.2, 3.15, 4.4, 0, 1.9, -4.2, 36], { title: "NIGHT SHIFT", fx: [tone(.15, 260, .5, .05, 120), ...thud(.72), scrape(.74, .3, .16, .3), tone(1.7, 1046, .3, .03)] }),
    ],
    start: { picture: 0 },
    tracks: {
      picture: [[3.6, .01, 1, "none"], [6.2, .01, 2, "none"], [7.75, .01, 3, "none"]],
      ram: [[2.95, .4, -.35], [3.38, .22, 1, "power3.in"], [3.7, .6, 0], [5.6, .38, -.45], [5.98, .22, 1, "power3.in"], [6.3, .5, 0], [7.2, .3, -.5], [7.54, .21, 1, "power3.in"], [7.9, .6, 0]],
      jolt: [[3.6, .04, 1, "none"], [3.64, .5, 0], [6.2, .04, 1, "none"], [6.24, .5, 0], [7.75, .04, 1.4, "none"], [7.79, .6, 0], [22.5, .04, 1.6, "none"], [22.54, .5, 0]],
      tilt: [[6.2, .1, .035], [7.75, .1, .07], [9.4, .7, .13], [21.95, .56, .42, "power3.in"], [22.51, .16, .37], [22.67, .16, .4]],
      lean: [[11.1, .9, 1], [14.6, .6, 0]],
    },
    screen: c => "footage" + Math.round(c.picture),
    moves: {
      earl: [["eye", 14.8, .42, 1], ["nod", 16.1, .09, .4], ["nod", 18.2, .06, .5], ["eye", 23.3, .4, 1.4]],
      kevin: [["hop", 3.62, .1], ["hop", 6.22, .1], ["eye", 11.4, -.35, .5], ["eye", 12.1, .35, .4], ["bounce", 13.4, .045, .9], ["hop", 22.55, .2]],
      karen: [["hop", 3.66, .07], ["shake", 6.9, .1, .9], ["look", 19.5, .5, 1.6], ["hop", 22.52, .16]],
      player: [["hop", 3.64, .08], ["look", 19.6, -.55, 1.5], ["hop", 22.58, .18], ["look", 23.4, -.5, 2]],
    },
    blocking: c => ({
      // The front plate meets the depressed switch at (1.55, .71, -3.81).
      earl: [1.55, -1.7 - 1.12*c.ram, 0, 0],
      kevin: [-.72, -.65 - .5*c.lean, .04, .05*c.lean],
      player: [-2.75, -.35 - .25*c.lean, -.18, .03*c.lean],
      karen: [3.95, .1, .34, 0],
    }),
  },

  // Match 2. Gary has a new job and one question.
  binder: {
    cast: ["gary", "earl", "kevin", "player"], props: ["monitor", "binder"], music: ["night", 0],
    ...binderBeats,
    screen: c => c.zoom ? "lunch" : "still" + Math.round(c.clock),
    blocking: c => ({
      gary: c.here ? [-1.75 + 3*c.chase, -1.25 - .75*c.close + 2.6*c.chase, -.12 - 2.1*c.chase, .05*c.close] : [-7.4 + 4.75*c.enter, -1.62, -PI/2, 0],
      earl: [1.35, -1.7, .75 - .35*c.clock/3, 0],
      kevin: [2.75 + .1*c.back, .55 + 1.9*c.back, .06, 0],
      player: [4.8, 1.15, .42, 0],
    }),
  },

  // Match 3. Every sensor in the catalogue, and he owns all of them.
  motionSensor: {
    cast: ["kevin", "earl", "karen", "player"], props: ["sensors"], music: ["night", 6.4],
    beats: [
      beat("permit", 3.6, [.7, 2.35, 5.9, .1, 1.2, -1.3, 42], { ...say("UB04_EARL_01", .8), fx: [tone(.05, 84, 3, .03, 96), ...relay(.2)] }),
      beat("hold", 3.2, [.2, 1.42, 3.25, 0, 1.12, -.4, 34], { quiet: true, sharp: 1.4, push: .09, fx: [.3, 1.1, 1.9, 2.7].map(at => tone(at, 1240, .03, .04)) }),
      beat("nobody", 2.3, [-2.6, 1.55, 3.1, -3.1, 1.15, -1.1, 40], { quiet: true, sharp: 2.2, fx: [.4, 1.2, 2].map(at => tone(at, 1240, .03, .04)) }),
      beat("squeak", 2.5, [-1.61, .46, 1.41, -.62, .33, .13, 29], { quiet: true, sharp: .47, move: [0, 1.15, [-1.57, .33, 1.13, -.62, .33, .13, 30]], fx: [tone(.4, 1240, .03, .04), tone(1.5, 1900, .24, .11, 2600), scrape(1.5, .14, .05, .3)] }),
      beat("rolling", 3.9, [-.9, 1.95, 4.7, .75, 1.35, -1.5, 46], { ...say("UB04_EARL_02", .75), move: [.96, 2.14, [.5, 1.38, 4.24, 1.18, 1.25, -.9, 42]], fx: [...relay(.02), ...siren(.08), scrape(1.05, .8, .12, .8), ...siren(2.1), ...relay(2.05)] }),
      beat("caughtHim", 4.1, [1.35, 1.5, 2.35, 2.05, 1.3, -1.1, 40], { quiet: true, sharp: 1.6, push: .06, fx: [tone(.5, 1240, .03, .05), tone(1.3, 1240, .03, .05), tone(2.7, 1700, .3, .1, 2300), ...siren(2.95)] }),
      beat("breathed", 3.1, [-3.35, 1.5, 1.95, -4.05, 1.26, -1.3, 38], { ...say("UB04_KAREN_01", 1.1), sharp: 1.4 }),
      beat("caught", 3, [.45, 1.5, 3.5, -1.15, 1.1, -.55, 42], { title: "SUNDIAL STATION", sharp: 2, fx: [tone(.3, 196, .5, .05, 98), ...siren(1.5)] }),
    ],
    tracks: {
      inch: [[10.55, .2, 1, "power1.out"]], red: [[11.62, .08, 1, "none"]], swivel: [[11.64, .35, 1, "back.out(1.7)"]],
      charge: [[12.6, .9, 1, "power2.in"], [13.5, .16, 1.06, "power2.out"]], accuse: [[13.55, .3, 1, "back.out(1.7)"]], creep: [[18.15, .3, 1]],
    },
    moves: {
      kevin: [["eye", 4.2, -.4, .5], ["eye", 5.2, .4, .5], ["tremble", 5.7, .013, 1.1], ["hop", 11.65, .24], ["look", 13.7, -.45, 1.8], ["sink", 22.9, .08, .9], ["bounce", 24.1, .07, 1.2]],
      earl: [["eye", 16, .42, .6], ["eye", 17, -.42, .6], ["tremble", 16.2, .012, 1.8], ["hop", 18.5, .12]],
      karen: [["eye", 7.4, -.4, .8], ["look", 20.1, -.22, .7], ["nod", 21.6, .07, .5]],
      player: [["eye", 7.2, .4, .7], ["eye", 8.2, -.35, .5], ["hop", 11.7, .16], ["look", 23.5, -.5, 2]],
    },
    blocking: c => ({
      kevin: [0, -.45 + .035*c.inch, PI, 0],
      earl: [3.35 - 1.3*c.charge + .1*c.creep, -1.75 + .65*c.charge - .06*c.creep, PI - 1.1 + .55*c.charge, 0],
      player: [-2.15, -.75, PI + .3, 0],
      karen: [-4.05, -1.45, PI + .52, 0],
    }),
  },

  // Match 4. The best view of the red vehicle belongs to nobody.
  stakeout: {
    cast: ["greg", "player", "kevin", "karen"], props: ["hideout", "tug", "disguise"], music: ["night", 0],
    beats: [
      beat("plant", 4.2, [-.2, 2.4, 6.65, -.15, .98, -1.2, 43], { move: [.6, 3.44, [-.65, 1.56, 5.35, .65, .96, -1.05, 38]], fx: [tone(.05, 84, 2.6, .03, 96), scrape(.4, 1.4, .06, .92), tone(2.9, 1240, .04, .03, 1500)] }),
      beat("eagle", 5.1, [.94, 1.48, 2.15, 1.74, .95, -2.1, 36], { ...say("UB05_GREG_01", 1), move: [1.3, 4.05, [.35, 1.29, 1.23, 1.68, 1.03, -1.86, 36]], sharp: 1.5, fx: [scrape(.2, .2, .1, .5), ...relay(.75), ...relay(4.35)] }),
      beat("suspect", 2.7, [.23, 1.4, -1.3, -2.3, 1.1, .2, 38], { quiet: true, sharp: 1.7, push: .08 }),
      beat("backup", 4.8, [.64, 1.44, .59, 1.48, 1.12, -1.51, 35], { ...say("UB05_GREG_02", 2.35), quiet: true, sharp: .9, fx: [scrape(.7, .12, .1, .4), tone(.75, 320, .08, .06, 160), scrape(3.45, .12, .12, .4), tone(3.5, 420, .1, .07, 210)] }),
      beat("shuffle", 5, [-.42, 1.88, 5.25, .52, .98, -1.2, 41], { move: [1.3, 4.22, [.2, 1.47, 4.95, 2.34, .94, -1.5, 39]], fx: [scrape(.7, .55, .13, .6), scrape(2.4, .55, .13, .6), scrape(3.7, .22, .13, .6)] }),
      beat("tug", 4.2, [.62, 2.04, 1.82, -1.47, 1.42, -4.68, 43], { title: "CART RAVE", fx: [scrape(.1, 3.9, .07, .95), tone(.1, 62, 3.9, .05, 58), tone(1.7, 587, .16, .03), tone(2, 587, .16, .03)] }),
    ],
    tracks: {
      arrive: [[.2, 1.7, 1, "power2.out"]], radio: [[4.95, .1, 1, "none"], [8.55, .1, 0, "none"]],
      drop: [[12.67, .61, 1, "none"]], swap: [[15.14, .36, 1, "back.out(1.8)"]],
      sneak: [[17.5, .55, .4], [19.2, .55, .8], [20.5, .22, .93]], tug: [[21.8, 4.2, 1, "none"]],
    },
    moves: {
      greg: [["sink", 0, .3, 3.56], ["hop", 4.15, .23, .6], ["eye", 8.8, -.3, .4], ["nod", 13.03, .1, .65], ["eye", 13.75, -.3, .35], ["hop", 15.25, .06], ["nod", 16, .06, .4]],
      player: [["look", 2.4, -.28, 14], ["look", 18.1, -.38, 7]],
      kevin: [["look", 2.7, -.3, 5], ["look", 10.2, .35, 1.2], ["look", 18.2, -.5, .8]],
      karen: [["shake", 3, .1, .9], ["look", 18.15, -.4, .8]],
    },
    blocking: c => ({
      greg: [1.98 + 1.75*c.sneak, -2.3 + .27*c.sneak, PI - .55, 0],
      player: [-4.5 + 2.2*c.arrive, 1.0 - .75*c.arrive, -.79, 0],
      kevin: [-6.4 + 2.3*c.arrive, 2.0 - .7*c.arrive, -1.15, 0],
      karen: [-5.8 + 2.1*c.arrive, -1.2, -1.45, 0],
    }),
  },

  // Match 5. The first real clue, handled by the wrong department.
  lockdown: {
    cast: ["earl", "gary", "kevin", "greg"], props: ["evidence", "barrier", "disguise"], music: ["brown", 0],
    beats: [
      beat("exhibit", 3.4, [-.3, 2.18, 6.45, 1.13, 1.21, -1.45, 42], { ...say("UB06_EARL_01", .9), move: [.56, 2.72, [.95, 1.7, 4.65, .14, 1.32, -1.1, 35]], fx: [...relay(.2)] }),
      beat("peel", 2.5, [-.34, 1.61, 1.28, -.15, 1.5, -.83, 31], { sharp: .65, push: .08, fx: [tone(.2, 311, 1.8, .045, 294)] }),
      beat("notMine", 5, [-.48, 2.31, 1.46, -1.92, 1.32, -1.75, 40], { ...say("UB06_GARY_01", 2.75), insert: [0, 1.82, [-1.5, 4.13, -.05, -1.82, 1.95, -1.61, 33], .68], move: [1.83, 2.8, [-.2, 1.52, 1.12, -1.78, 1.21, -1.58, 38]], quiet: true, sharp: 1.4, fx: [scrape(.5, .1, .06, .3), scrape(.95, .1, .06, .3), scrape(1.3, .22, .07, .3)] }),
      beat("glances", 3.2, [.42, 1.52, 5.15, 1.13, 1.13, -1.45, 40], { quiet: true }),
      beat("someone", 3.6, [1.59, 1.58, 1.4, 1.63, 1.4, -1.65, 39], { ...say("UB06_EARL_02", 1.2), sharp: 1.5, push: .08 }),
      beat("seal", 3.1, [-3.92, 2.54, 5.16, 1.55, 1.22, 1.24, 42], { ...say("UB06_EARL_03", .35), fx: [...siren(.3), ...thud(1.55), ...siren(1.9)] }),
      beat("wrongSide", 5, [.52, 2.06, .38, 1.88, 1.1, 3.35, 39], { ...say("UB06_GREG_01", 2.9), move: [2.2, 3.08, [1.21, 2.31, .24, 1.95, .98, 3.21, 38]], quiet: true, title: "NIGHT SHIFT", sharp: 1.9, fx: [tone(.72, 540, .09, .08, 420), tone(1.5, 540, .09, .08, 420), tone(1.95, 540, .09, .1, 380)] }),
    ],
    tracks: {
      lean: [[6, .6, 1], [8.4, .5, 0]], turn: [[14.8, .6, 1]],
      barrier: [[18.8, .45, 1.06, "power3.in"], [19.25, .14, .96], [19.39, .16, 1]],
      red: [[18, .1, 1, "none"]], approach: [[16.9, 2.65, 1, "power1.out"]],
      count: [[6.1, .32, -.17], [6.63, .24, 0], [6.99, .24, .17], [7.61, .45, 0]],
    },
    moves: {
      earl: [["bump", 1, .14, .5], ["look", 11.1, -.55, .7], ["look", 12.6, 1.35, .72], ["hop", 19.27, .1]],
      gary: [["nod", 6.4, .09, .35], ["nod", 6.85, .09, .35], ["nod", 7.2, .11, .45], ["shake", 8.5, .13, .9], ["sink", 10.1, .08, 1.2], ["look", 11.5, .55, 1.7], ["hop", 19.3, .16]],
      kevin: [["look", 11.9, -.57, 1.45], ["tremble", 12.8, .016, 1.4], ["hop", 19.28, .2]],
      greg: [["bump", 21.36, .45, .4], ["bump", 22.14, .45, .4], ["bump", 22.59, .45, .4], ["eye", 23.15, .4, .3], ["sink", 24.7, .1, 2]],
    },
    blocking: c => ({
      earl: [1.63, -1.75, PI - .55 + .2*c.turn, .02*c.turn],
      gary: [-2.05 + .3*c.lean, -1.95 + .2*c.lean, PI + .62 + .15*c.lean + c.count, .05*c.lean],
      kevin: [4.42, -1.05, PI - .63, 0],
      greg: [1.94, 7.45 - 4*c.approach, .06, 0],
    }),
  },

  // Boss introduction. Everybody is a suspect, including the undercover one.
  arrest: {
    cast: ["earl", "player", "kevin", "karen", "greg"], music: ["brown", 0],
    beats: [
      beat("active", 3.3, [1.84, 2.48, 6.27, .07, 1.23, -.9, 42], { ...say("UB07_EARL_01", .7), move: [0, 2.79, [.23, 1.37, 5.2, .75, 1.2, -.66, 42]], fx: [...relay(.1)] }),
      beat("interfering", 3.7, [.55, 1.75, 3.7, -1.35, 1.1, -1.4, 43], { ...say("UB07_EARL_02", .4), sharp: 2.4, fx: [2.1, 2.4, 2.7].map(at => tone(at, 1600, .1, .035, 2000)) }),
      beat("arrest", 4, [.25, 1.42, 1.75, 3.3, 1.42, .35, 37], { ...say("UB07_EARL_03", 1), sharp: 1.8, push: .07 }),
      beat("lineup", 2.1, [-1.6, 1.9, 4.3, -2.32, 1.12, -1.6, 46], { quiet: true, move: [.24, 1.83, [-3.29, 1.55, 3.5, -3.76, 1.13, -1.75, 40]] }),
      beat("meToo", 2.8, [-4.38, 1.5, 1.38, -4.91, 1.12, -2.0, 37], { ...say("UB07_GREG_01", 1.1), quiet: true, sharp: 1.5 }),
      beat("yes", 2.2, [.25, 1.42, 1.75, 3.3, 1.42, .35, 35], { quiet: true, sharp: 1.8, fx: [tone(1.2, 126, .2, .1, 50)] }),
      beat("challenge", 3, [-.5, 2.11, 3.96, 1.64, 1.14, .1, 44], { move: [.16, 1.36, [1.11, 1.02, 3.78, 1.71, 1.09, .02, 46]], title: "OFFICER EARL", fx: [scrape(.15, .8, .08, .9), tone(.95, 126, .2, .1, 50), ...siren(1.5)] }),
    ],
    tracks: { step: [[18.2, .9, 1, "power2.out"]], red: [[19.5, .1, 1, "none"]] },
    moves: {
      earl: [["bump", 5.1, .3, .5], ["nod", 8.1, .07, .4], ["look", 9.6, .3, .8], ["eye", 16.2, .4, .6], ["nod", 17.2, .12, .5]],
      player: [["flinch", 5.15, .22, .8], ["look", 11.14, -.52, 2.5]],
      kevin: [["flinch", 5.45, .3, .8], ["look", 11.3, -.58, 2.5]],
      karen: [["shake", 5.7, .08, .8], ["look", 11.45, -.61, 4.3]],
      greg: [["look", 11.69, -.47, .4], ["look", 12.59, .37, 1], ["tremble", 13.6, .012, 1.2], ["sink", 14.9, .09, 4]],
    },
    blocking: c => ({
      earl: [3.3, .35, PI/2 + .12, .03*c.step],
      player: [.55 - .6*c.step, -1.0 + .55*c.step, PI - .2 + 1.5*c.step, 0],
      kevin: [-1.45, -1.45, PI - .1, 0],
      karen: [-3.2, -1.75, PI + .08, 0],
      greg: [-5.0, -2.15, PI + .1, 0],
    }),
  },
  // Every later attempt keeps the charges and drops the speech.
  arrestAgain: {
    cast: ["earl", "player"], music: ["brown", 4.2],
    beats: [
      beat("again", 3, [.25, 1.42, 1.75, 3.3, 1.42, .35, 37], { ...say("UB07_EARL_04", .4), sharp: 1.8 }),
      beat("challenge", 2, [-.5, 2.11, 3.96, 1.64, 1.14, .1, 44], { move: [.16, 1.36, [1.11, 1.02, 3.78, 1.71, 1.09, .02, 46]], title: "OFFICER EARL", fx: siren(.3) }),
    ],
    tracks: { step: [[3, .9, 1, "power2.out"]], red: [[3.3, .1, 1, "none"]] },
    moves: { earl: [["shake", .3, .07, .6], ["nod", 1.7, .08, .5]], player: [["bump", 3.9, .22, .4]] },
    blocking: c => ({ earl: [3.3, .35, PI/2 + .12, .03*c.step], player: [-.05, -.45, -PI/2 - .1, 0] }),
  },

  // Phase 3. He has been waiting years to use this. So has the hinge.
  codeBrown: {
    cast: ["earl", "greg"], props: ["night"], music: ["code", 0],
    beats: [
      beat("whisper", 3, [2.0, 1.45, 1.9, 0, 1.35, -1.4, 38], { ...say("UB08_EARL_01", 1.7), quiet: true, sharp: 1.6, push: .1 }),
      beat("armor", 1.6, [3.51, .91, .06, .82, 1.16, -1.32, 38], { sharp: 1.04, fx: [scrape(.05, .4, .14, .75), ...thud(.4), ...thud(.58)] }),
      beat("stuck", 3.8, [-2.0, .95, 3.4, 0, 2.0, -1.4, 50], { insert: [.69, 2.12, [-1.42, 2.52, 1.98, 0, 3.44, -1.5, 32], 1], fx: [tone(.15, 190, .55, .08, 420), tone(.75, 420, .1, .07, 300), tone(1.5, 200, .22, .05, 260), tone(1.9, 200, .22, .05, 260), ...thud(2.62), ...relay(2.7), ...relay(2.82), ...relay(2.94), ...relay(3.06), ...siren(3.05)] }),
      beat("gate", 2.9, [.1, 1.62, -3.55, 0, 1.12, -7.4, 42], { ...say("UB08_GREG_01", .7), sharp: 2.2, fx: [scrape(1.9, .6, .13, .85), ...thud(2.45)] }),
      beat("leave", 3.4, [.55, .8, 3.35, 0, 1.85, -1.4, 48], { ...say("UB08_EARL_02", .5), title: "CODE BROWN", move: [.19, 2.82, [1.27, .57, 3.04, 0, 1.78, -1.34, 47]], fx: siren(.1) }),
    ],
    start: { door: 1 },
    tracks: {
      open: [[3.05, .45, .55, "power3.in"], [4.75, .6, .72], [6.05, .2, .77], [6.45, .2, .72], [7.2, .3, 1, "back.out(1.6)"]],
      swell: [[3.1, .5, 1, "back.out(2)"]], red: [[7.3, .2, 1, "none"]], door: [[10.2, .75, 0, "power2.in"]], spin: [[7.5, 7.2, 1, "none"]],
    },
    moves: {
      earl: [["tremble", .4, .008, 1.2], ["tremble", 2.3, .02, .8], ["hop", 3.45, .1], ["wheelie", 5.9, .07, .5], ["hop", 6.85, .3, .55], ["nod", 12.4, .05, .5]],
      greg: [["shake", 8.6, .06, .5], ["flinch", 10, .3, 3]],
    },
    blocking: () => ({ earl: [0, -1.5, PI, 0], greg: [0, -7.3, PI, 0] }),
  },

  earlLoss: {
    cast: ["earl", "player"], props: ["barrier"], music: ["brown", 0],
    beats: [
      beat("escorted", 2.6, [-1.1, 2.1, 6.9, 1.6, 1.05, 1.6, 42], { move: [0, 1.52, [-1.65, 1.58, 7.45, 1.71, 1.03, 2.08, 42]], fx: [scrape(.1, 1.1, .07, .92), ...thud(1.75)] }),
      beat("appeal", 4.8, [.5, 2.15, 3.7, 1.75, 1.15, .1, 40], { ...say("UB09_EARL_01", .9), quiet: true, sharp: 1.7, push: .06 }),
    ],
    tracks: { out: [[0, 1.3, 1, "power2.out"]], barrier: [[1.3, .45, 1.06, "power3.in"], [1.75, .14, .96], [1.89, .16, 1]], off: [[6, 1.1, 1]] },
    moves: { earl: [["hop", 1.78, .08], ["nod", 5.4, .07, .5]], player: [["hop", 1.8, .14], ["sink", 5.5, .09, 3]] },
    blocking: c => ({ earl: [1.7, .1, PI + .25 + 1.1*c.off, 0], player: [1.95, 1.95 + 2.7*c.out, .1, 0] }),
  },

  // He asks for exactly what he denied everyone else.
  earlVictory: {
    cast: ["earl", "kevin", "player", "greg"], props: ["night"], music: ["night", 0],
    beats: [
      beat("wreck", 3, [-1.75, 1.35, 3.66, .1, 1.81, -1.5, 49], { quiet: true, fx: [tone(.1, 520, 1.1, .05, 120), scrape(.9, .12, .2, .4), tone(.92, 210, .3, .1, 70), ...thud(2.1)] }),
      beat("dignity", 3, [-2.39, 1.25, 2.2, 0, 1.55, -1.5, 45], { quiet: true, sharp: 1.8, fx: [tone(.4, 160, .7, .06, 330), tone(1.15, 330, .3, .07, 90), ...thud(1.5), scrape(2.1, .3, .05, .4)] }),
      beat("sitDown", 4.8, [.6, 1.45, 2.35, 0, 1.3, -1.5, 37], { ...say("UB10_EARL_01", 1), move: [.58, 3.74, [.05, 1.15, 1.96, 0, 1.13, -1.31, 35]], sharp: 1.48 }),
      beat("fifteen", 2.3, [-3.65, 1.45, 2.62, -4.18, 1.14, -1.4, 41], { quiet: true, sharp: 2 }),
      beat("sixteen", 3.7, [-1.21, 1.4, 2.24, -2.23, 1.16, -.95, 40], { ...say("UB10_KEVIN_01", 1.6), quiet: true, sharp: 1.6 }),
      beat("clockOut", 3, [1.2, 2.2, 5.6, -.6, 1.15, -1.3, 43], { fx: [tone(.7, 880, .5, .05), tone(.85, 1318, .6, .04), scrape(.4, 1.9, .06, .92)] }),
      beat("break", 4.2, [1.7, 1.5, 3.2, 1.2, 1.2, -1.7, 42], { move: [1.51, 3.83, [1.15, 1.02, 2.77, 1.19, 1.06, -1.48, 39]], sharp: 1.88, fx: [scrape(.4, 1.1, .06, .9), tone(2.7, 330, .6, .025, 190), tone(3.2, 1046, .35, .04)] }),
    ],
    start: { open: 1, swell: 1 },
    tracks: {
      sag: [[.1, 1.2, .8, "bounce.out"], [3.4, .6, .3], [4.1, .4, 1, "bounce.out"]], open: [[.9, .9, .3, "bounce.out"], [2, .15, .22]], swell: [[.2, 2, 0]],
      near: [[13.4, .9, 1, "power2.out"]], leave: [[17.2, 2.4, 1, "power1.in"]], join: [[20.2, 1.2, 1, "power2.out"]],
    },
    moves: {
      earl: [["hop", .9, .14], ["wheelie", 3.4, .16, .8], ["sink", 4.4, .1, 30], ["eye", 6.4, .4, .4], ["nod", 8.6, .06, .5], ["look", 21.9, .42, 3]],
      kevin: [["hop", 2.12, .1], ["look", 11.2, -.98, .95], ["nod", 14.9, .08, .5], ["bounce", 15.8, .05, .8]],
      player: [["hop", 2.14, .1], ["look", 11.4, .4, 1.05]],
      greg: [["hop", .95, .2], ["shake", 5.2, .1, .8], ["look", 17.8, -.35, 1.2], ["sink", 21.7, .1, 6], ["look", 22.2, -.38, 3]],
    },
    blocking: c => ({
      earl: [0, -1.5, PI + .06, .05*c.sag],
      kevin: [-3.35 + 1.0*c.near - .6*c.leave, -1.15 + .2*c.near + 4.6*c.leave, PI + .5 + .3*c.near - .7*c.leave, 0],
      player: [-5.1, -1.7 + 5.4*c.leave, PI + .3 - .2*c.leave, 0],
      greg: [3.9 - 1.5*c.join, -2.9 + 1.0*c.join, PI - .5 + .35*c.join, 0],
    }),
  },

  // Aftermath. Karen reads the paperwork. That is how you know it is serious.
  paperTrail: {
    cast: ["karen", "gary", "kevin"], props: ["monitor", "copier", "evidence", "roster", "tug"], music: ["night", 0],
    beats: [
      beat("wentIn", 3.7, [-1.0, 2.4, 1.2, .42, 1.9, -4.2, 41], { ...say("UB11_KAREN_01", 1.1), fx: [tone(.05, 84, 3, .03, 90), ...relay(.3)] }),
      beat("cameOut", 4, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { ...say("UB11_KAREN_02", 1.9), quiet: true, fx: [...relay(.25)] }),
      beat("notices", 2.6, [.3, 1.5, -3.96, 1.25, 1.36, -1.25, 53], { quiet: true, sharp: 1.4, push: .06 }),
      beat("copies", 3.3, [2.75, 2.3, 1.0, 3.05, .95, -2.2, 40], { insert: [1.79, 3.3, [2.14, 1.85, -3.07, 3.02, .8, -2.59, 28], .38], fx: [scrape(.35, 1.5, .08, .93), tone(.35, 340, 1.4, .035, 420), scrape(1.9, .4, .1, .7)] }),
      beat("wrongBanana", 5.6, [-4.05, 1.55, 1.55, -4.73, 1.2, -1.7, 42], { ...say("UB11_GARY_01", 2.2), quiet: true, sharp: 1.5, move: [.74, 3.25, [-4.72, 1.41, 1.12, -4.22, 1.17, -1.77, 41]] }),
      beat("roster", 3.6, [-6.05, 1.75, -1.67, -6.05, 1.75, -4.28, 40], { quiet: true, sharp: .58, move: [1.04, 2.66, [-6.05, 1.19, -2.24, -6.05, 1.19, -4.28, 39]], fx: [tone(1.2, 311, 2, .045, 294)] }),
      beat("tug", 4.3, [-1.0, 1.25, 1.12, 1.1, .87, 5.5, 42], { move: [.38, 3.54, [.35, .74, 1.21, -1.42, .73, 5.5, 38]], title: "CHAPTER 2 COMPLETE", fx: [scrape(.1, 3.9, .07, .95), tone(.1, 62, 4, .05, 56), tone(1.9, 587, .16, .03), tone(2.2, 587, .16, .03)] }),
    ],
    tracks: {
      out: [[3.95, .01, 1, "none"]], back: [[8, .5, 1]], copy: [[10.65, 1.5, 1, "none"]], page: [[12.2, .5, 1, "power2.out"]],
      sit: [[17.9, .8, 1]], there: [[10.3, .01, 1, "none"]], tug: [[22.8, 4.3, 1, "none"]],
    },
    screen: c => c.out ? "exit" : "entry",
    moves: {
      karen: [["nod", 1.6, .04, .6], ["flinch", 8, .16, 1.6], ["nod", 12.8, .06, .4]],
      gary: [["look", 14, .32, .9], ["look", 15, -.2, .5], ["nod", 15.4, .05, .4], ["shake", 18.2, .07, .8], ["sink", 18, .12, 12]],
      kevin: [["look", 2.4, -.4, 1]],
    },
    blocking: c => c.there
      ? { karen: [1.15, -1.25, -1.1, 0], gary: [-4.0, -1.95, PI - .42, .02*c.sit], kevin: [-1.7, -.5, PI + .2, 0] }
      : { karen: [1.25, -1.55, .3 + .1*c.back, 0], gary: [-4.0, -1.95, PI - .42, 0], kevin: [-5.4, 1.4, .3, 0] },
  },

  // A retry or a second visit. The crew rolls out of the lift and starts.
  nightTravel: {
    cast: ["player", "karen", "kevin", "greg"], music: ["night", 6.4],
    beats: [beat("arrival", 2.4, [1.15, 1.75, 4.7, -.1, 1.15, -2.2, 42], { move: [.08, 2.07, [-.28, 1.26, 5.08, .4, 1.09, -1.48, 38]], fx: [tone(.02, 1046, .4, .05), scrape(.1, 1.5, .1, .9)] })],
    start: { door: 1 },
    tracks: { roll: [[.1, 2.2, 1, "power2.out"]] },
    moves: { greg: [["hop", .5, .18], ["look", .9, -.3, 2]], kevin: [["bounce", 1.5, .05, .8]] },
    blocking: c => ({
      player: [-.2 - .2*c.roll, -5.6 + 4.9*c.roll, PI - .05, 0],
      karen: [.95 + .75*c.roll, -7.0 + 4.6*c.roll, PI - .15, 0],
      kevin: [-1.0 - 1.1*c.roll, -7.6 + 4.6*c.roll, PI + .15, 0],
      greg: [3.9, -3.6, PI - .55, 0],
    }),
  },
};

const DESTINATIONS = { rooftop: "NIGHT SHIFT", zanzibar: "SUNDIAL STATION", classicRecord: "CART RAVE" };
const NIGHT_CUES = new Set(["enhance", "binder", "motionSensor", "stakeout", "lockdown", "arrest", "codeBrown", "earlLoss", "earlVictory", "paperTrail"]);

/** Which Chapter 2 cut a cue plays, or null when the cue belongs elsewhere. */
export function nightSceneFor(cue, context = {}) {
  if (cue === "arrest" && context.retry) return "arrestAgain";
  if (cue === "travel" && context.chapter === 2) return "nightTravel";
  return NIGHT_CUES.has(cue) ? cue : null;
}

export function nightShots(id, context = {}) {
  let startSec = 0;
  return nightScenes[id].beats.map(b => {
    const title = b.id === "arrival" ? DESTINATIONS[context.levelId] ?? "NIGHT SHIFT"
      : b.id === "challenge" ? `OFFICER EARL   /   PHASE ${context.phase ?? 1}` : b.title;
    const shot = { ...b, title, startSec, pictureDuration: b.duration, night: id, music: nightScenes[id].music };
    startSec = Number((startSec + b.duration).toFixed(3));
    return shot;
  });
}

/** @param {NightBeat} shot */
function frameNight(shot, elapsed, steady) {
  const { insert, move, push } = shot;
  let { camera, sharp } = shot;
  if (insert && elapsed >= insert[0] && elapsed < insert[1]) {
    camera = insert[2];
    sharp = insert[3];
  } else if (!steady && move) {
    const [start, end, target] = move;
    const u = Math.min(1, Math.max(0, (elapsed-start)/(end-start)));
    camera = camera.map((v, i) => v+(target[i]-v)*u*u*(3-2*u));
  } else if (!steady && push) {
    camera = creep(camera, elapsed/shot.duration, push);
  }
  // The focus plane travels with the subject, including during a dolly.
  const [x, y, z, a, b, d] = camera;
  return { camera, focus: sharp ? [Math.hypot(x-a, y-b, z-d), sharp, 5] : null };
}

/** Builds the paused timeline and samples it at any scene time. */
export function directNight(id, steady = false, flashes = true, still = false) {
  const scene = nightScenes[id], shots = nightShots(id);
  const last = shots[shots.length-1], length = last.startSec + last.duration;
  const timeline = gsap.timeline({ paused: true });
  /** @type {Record<string,number>} */
  const c = { ...scene.start };
  for (const [key, steps] of Object.entries(scene.tracks ?? {})) {
    let value = c[key] ??= 0;
    for (const [at, duration, next, ease = "sine.inOut"] of steps) {
      timeline.fromTo(c, { [key]: value }, { [key]: next, duration, ease, immediateRender: false }, at);
      value = next;
    }
  }
  // Hold the last frame. A long voice take must not run off the end.
  timeline.set({}, {}, length);
  function renderAt(time) {
    const t = Math.max(0, Math.min(length, time));
    timeline.totalTime(t, true);
    const { _gsap, ...controls } = /** @type {Record<string, any>} */ (c);
    void _gsap;
    const shot = shots.findLast(s => s.startSec <= t) ?? shots[0];
    const elapsed = t - shot.startSec;
    return {
      ...controls, t, id: shot.id, elapsed, ...frameNight(shot, elapsed, steady || still),
      alarm: controls.red ? controls.red*(flashes ? .5 + .5*Math.sin(t*15) : .5) : 0,
      screen: scene.screen?.(controls) ?? "",
      poses: applyMoves(scene.blocking(controls), scene.moves, t, still),
    };
  }
  return { shots, length, renderAt, dispose: () => timeline.kill() };
}
