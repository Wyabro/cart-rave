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
// A relay catches, then the motor and its upper partial coast down together.
const siren = at => [scrape(at, .07, .085, .48), tone(at, 215, .76, .088, 148),
  tone(at, 438, .73, .048, 302), scrape(at+.02, .66, .047, .87)];
const relay = at => [tone(at, 1480, .05, .07, 620), scrape(at, .07, .08, .35)];

const TUBE = [0, 2.3, -1.15, 0, 2.3, -4.2, 43], GARY = [-.68, 1.55, -3.96, -1.75, 1.12, -2.15, 47];
// The binder scene in beats. Take lengths are the current voice files.
const binderBeats = layoutBeats([
  ["reassigned", { camera: [.95, 1.29, 2.9, -2.05, 1.36, -1.5, 43], move: [0, 1.22, [.2, 1.49, 2.4, -2.39, 1.14, -1.62, 37]], sharp: 1.6, line: ["UB03_GARY_01", 1.1, 1.18], hold: .42 }, end => ({
    tracks: { enter: [[0, 1.1, 1, "power2.out"]] },
    moves: { gary: [["sink", end-.15, .085, .4]] },
    faces: { gary: [[0, "sulk"]], earl: [[0, "flat"]], kevin: [[0, "smile"]], player: [[0, "flat"]] },
    fx: [scrape(.1, .91, .1, .9), tone(1, 126, .16, .08, 52), tone(end, 330, .36, .025, 190)],
  })],
  ["binder", { camera: [.25, 1.46, -1.62, -1.35, 1.12, -1.62, 38], seconds: 1.62, sharp: .8 }, () => ({
    tracks: { up: [[.11, .35, 1, "power2.out"], [1.61, .01, 0, "none"]] },
    faces: { gary: [[.35, "smug", .2]] },
    fx: [scrape(.1, .25, .09, .6), ...thud(.46)],
  })],
  // The clock jumps under Earl's first words. Kevin does not.
  ["still", { camera: TUBE, line: ["UB03_EARL_01", 1.35, 2.5], hold: .45 }, () => ({
    tracks: { clock: [[.37, .01, 1, "none"], [.86, .01, 2, "none"], [1.35, .01, 3, "none"]], here: [[2, .01, 1, "none"]] },
    fx: [.37, .86, 1.35].flatMap(relay),
  })],
  ["question", { camera: GARY, line: ["UB03_GARY_02", .54, .94], hold: .4, sharp: 1.04 }, end => ({
    tracks: { close: [[0, .75, 1]] },
    moves: { gary: [["nod", end-.65, .075, .55]] },
    faces: { gary: [[0, "glare", .28]] },
  })],
  ["answer", { camera: [2.6, 1.5, -2.85, 3.05, 1.2, .3, 41], move: [.14, .94, [2.96, 1.31, -2.5, 2.8, 1.22, .3, 39]], line: ["UB03_KEVIN_01", .88, 1.21], hold: 1.34, quiet: true, sharp: 1.45 }, end => ({
    tracks: { back: [[end+.16, 1.2, 1, "power1.in"]] },
    moves: {
      kevin: [["hop", .04, .13], ["look", .12, -.28, .33], ["eye", .64, .44, .36], ["nod", .65, .012, .7]],
      player: [["look", .32, .45, 2.6]],
    },
    faces: { kevin: [[.03, "shock", .08], [.57, "worry", .18], [end, "grin", .15], [end+.54, "worry", .19]], player: [[.64, "smug", .22]] },
    fx: [tone(.12, 1500, .12, .05, 1900), tone(end+.18, 1700, .16, .05, 2300), scrape(end+.24, 1.08, .05, .9)],
  })],
  ["lunch", { camera: TUBE, seconds: 1.45, quiet: true }, () => ({
    tracks: { zoom: [[.1, .01, 1, "none"]] },
    fx: [...relay(.1), tone(.35, 311, .98, .045, 294)],
  })],
  ["pursuit", { camera: [-.21, 1.49, -3.65, -1.58, .9, -1.15, 49], seconds: 2.1, title: "NIGHT SHIFT", sharp: 1.8,
    insert: [.63, 2.1, [3.65, 2.32, 5.75, -.68, 1.18, -.5, 43], 3.2] }, () => ({
    tracks: { chase: [[.65, 1.45, 1, "power1.in"]] },
    moves: { gary: [["look", .06, -.65, .82], ["nod", .24, .016, .57]] },
    faces: { gary: [[.14, "teeth", .22]] },
    fx: [scrape(.65, 1.36, .13, .8)],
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
      beat("footage", 3.35, [-.2, 3.15, 4.4, 0, 1.9, -4.2, 36], { ...say("UB02_EARL_01", .25), move: [0, 2.04, [.4, 3.28, 3.55, .12, 1.86, -4.2, 35]], fx: [tone(.05, 84, 2.5, .03, 96), ...relay(.2), scrape(2.27, .35, .05, .85), ...thud(2.8)] }),
      beat("worse", 2.25, [-.2, 3.1, 2.6, .1, 1.95, -4.2, 37], { ...say("UB02_EARL_02", .2), insert: [.85, 1.92, [3.96, .65, -3.09, 1.82, .53, -3.37, 41], .87], fx: [scrape(1.04, .35, .05, .85), ...thud(1.6), tone(1.64, 310, .3, .07, 520)] }),
      beat("worst", 1.45, TUBE, { quiet: true, fx: [...thud(.48), tone(.54, 210, .4, .08, 130), tone(.93, 240, .49, .035, 175)] }),
      beat("goodSide", 2.05, [-.25, 1.34, -3.75, -.72, 1.24, -.9, 36], { ...say("UB02_KEVIN_01", .5), quiet: true, sharp: 1.17 }),
      beat("sixteen", 3.15, [.29, 1.12, -3.9, 1.58, 1.29, -1.7, 42], { ...say("UB02_EARL_03", .32), sharp: 1.6, push: .05 }),
      beat("reaction", 1.05, [-2.05, 1.55, -3.75, -2.75, 1.1, -.5, 42], { quiet: true, sharp: 1.8 }),
      beat("warranty", 2.45, [-.2, 3.56, 4.4, 0, 1.95, -4.2, 36], { title: "NIGHT SHIFT", insert: [.83, 2.45, [.38, 2.19, -2.31, .42, 1.25, -.34, 56], 1.92], fx: [tone(.12, 260, .45, .05, 120), ...thud(.65), scrape(.68, .3, .16, .3), tone(1.66, 1046, .3, .03)] }),
    ],
    start: { picture: 0 },
    tracks: {
      picture: [[2.8, .01, 1, "none"], [4.95, .01, 2, "none"], [6.08, .01, 3, "none"]],
      ram: [[2.17, .38, -.35], [2.58, .22, 1, "power3.in"], [2.9, .44, 0], [4.35, .38, -.45], [4.73, .22, 1, "power3.in"], [5.02, .48, 0], [5.6, .25, -.5], [5.87, .21, 1, "power3.in"], [6.2, .5, 0]],
      jolt: [[2.8, .04, 1, "none"], [2.84, .5, 0], [4.95, .04, 1, "none"], [4.99, .5, 0], [6.08, .04, 1.4, "none"], [6.12, .6, 0], [13.95, .04, 1.6, "none"], [13.99, .5, 0]],
      tilt: [[4.95, .1, .035], [6.08, .1, .07], [6.55, .47, .13], [13.39, .56, .42, "power3.in"], [13.95, .16, .37], [14.11, .16, .4]],
      lean: [[7.07, .59, 1], [9.16, .58, 0]], recoil: [[12.33, 1.02, 1, "power1.out"]],
    },
    screen: c => "footage" + Math.round(c.picture),
    moves: {
      earl: [["eye", 9.15, .42, .56], ["nod", 9.45, .09, .4], ["nod", 11.37, .06, .5], ["hop", 13.94, .17], ["look", 14.61, .5, 1.3]],
      kevin: [["hop", 2.83, .1], ["hop", 4.99, .1], ["eye", 7.12, -.38, .4], ["look", 7.53, -.21, .85], ["hop", 13.97, .2], ["look", 14.43, -.45, 1.4]],
      karen: [["hop", 2.86, .07], ["shake", 5.44, .1, .9], ["look", 12.35, .5, 1.6], ["hop", 13.98, .16]],
      player: [["hop", 2.84, .08], ["look", 12.28, -.55, .94], ["hop", 14, .18], ["look", 14.72, -.5, 2]],
    },
    blocking: c => ({
      // The front plate meets the depressed switch at (1.55, .71, -3.81).
      // Back away from the desk just before the monitor pitches forward.
      earl: [1.55, -1.7 - 1.12*c.ram + 2.36*c.recoil, 0, 0],
      kevin: [-.72, -.65 - .5*c.lean + 1.25*c.recoil, .04, .05*c.lean],
      player: [-2.75, -.35 - .25*c.lean + .86*c.recoil, -.18, .03*c.lean],
      karen: [3.95, .1, .34, 0],
    }),
  },

  // Match 2. Kevin reverses out of his close-up, then Gary takes the same exit.
  binder: {
    cast: ["gary", "earl", "kevin", "player"], props: ["monitor", "binder"], music: ["night", 0],
    ...binderBeats,
    screen: c => c.zoom ? "lunch" : "still" + Math.round(c.clock),
    blocking: c => ({
      gary: c.here ? [-1.75 + c.chase, -1.25 - .75*c.close + 5.35*c.chase, -.12 - 2.78*Math.min(1, c.chase*3), .05*c.close] : [-7.4 + 4.75*c.enter, -1.62, -PI/2, 0],
      earl: [1.35, -1.7, .75 - .35*c.clock/3, 0],
      kevin: [2.75 - 5.95*c.back, .55 + 3.9*c.back, .06 - 1.19*Math.min(1, c.back*3), 0],
      player: [5.28, .65, .46, 0],
    }),
  },

  // Match 3. Every sensor in the catalogue, and he owns all of them.
  motionSensor: {
    cast: ["kevin", "earl", "karen", "player"], props: ["sensors"], music: ["night", 6.4],
    beats: [
      beat("permit", 2.9, [.7, .88, 5.9, .1, 1.2, -1.3, 48], { ...say("UB04_EARL_01", .28), fx: [tone(.05, 84, 2.45, .03, 96), ...relay(.2)] }),
      beat("hold", 1.65, [.2, 1.32, 3.25, 0, 1.12, -.4, 31], { quiet: true, sharp: 1.32, fx: [.18, .8, 1.42].map(at => tone(at, 1240, .03, .04)) }),
      beat("nobody", .95, [-2.6, 1.55, 3.1, -3.1, 1.15, -1.1, 40], { quiet: true, sharp: 2.2, fx: [.39].map(at => tone(at, 1240, .03, .04)) }),
      beat("squeak", 1.45, [-1.61, .4, 1.41, -.62, .33, .13, 26], { quiet: true, sharp: .47, move: [0, .67, [-1.57, .33, 1.13, -.62, .33, .13, 30]], fx: [tone(.08, 1240, .03, .04), tone(.77, 1900, .24, .11, 2600), scrape(.77, .14, .05, .3)] }),
      beat("rolling", 2.65, [-.9, 1.95, 4.7, .75, 1.35, -1.5, 46], { ...say("UB04_EARL_02", .26), move: [.47, 1.74, [.5, 1.38, 4.24, 1.18, 1.25, -.9, 42]], fx: [...relay(.02), ...siren(.08), scrape(.77, .8, .12, .8), ...siren(1.75), ...relay(1.66)] }),
      beat("caughtHim", 2.5, [1.35, 1.5, 2.35, 2.05, 1.3, -1.1, 40], { quiet: true, sharp: 1.6, push: .06, fx: [tone(.19, 1240, .03, .05), tone(.76, 1240, .03, .05), tone(1.29, 1700, .3, .1, 2300), ...siren(1.53)] }),
      beat("breathed", 1.75, [-3.35, 1.5, 1.95, -4.05, 1.26, -1.3, 38], { ...say("UB04_KAREN_01", .18), sharp: 1.4 }),
      beat("caught", 1.75, [.45, 1.5, 3.5, -1.15, 1.1, -.55, 42], { title: "SUNDIAL STATION", sharp: 2, fx: [tone(.3, 196, .5, .05, 98), ...siren(.73)] }),
    ],
    tracks: {
      inch: [[6.22, .21, 1, "power1.out"]], red: [[6.97, .08, 1, "none"]], swivel: [[6.99, .35, 1, "back.out(1.7)"]],
      charge: [[7.72, .83, 1, "power2.in"], [8.55, .16, 1.06, "power2.out"]], accuse: [[8.61, .3, 1, "back.out(1.7)"]], creep: [[10.82, .3, 1]],
    },
    moves: {
      kevin: [["eye", 3.02, -.43, .45], ["eye", 3.73, .43, .5], ["nod", 4.1, .015, .48], ["hop", 7, .24], ["look", 8.6, -.45, 1.8], ["sink", 13.8, .08, .55], ["bounce", 14.63, .07, .8]],
      earl: [["look", 9.62, .42, .51], ["eye", 10.28, -.45, .48], ["nod", 9.93, .013, 1.1], ["hop", 11.15, .15]],
      karen: [["eye", 4.67, -.42, .7], ["look", 12.12, -.22, .7], ["nod", 12.95, .066, .5]],
      player: [["eye", 4.62, .45, .59], ["hop", 7.05, .16], ["look", 14.25, -.5, 1.5]],
    },
    blocking: c => ({
      kevin: [0, -.45 + .09*c.inch, PI, 0],
      earl: [3.35 - 1.3*c.charge + .1*c.creep, -1.75 + .65*c.charge - .06*c.creep, PI - 1.1 + .55*c.charge, 0],
      player: [-2.15, -.75, PI + .3, 0],
      karen: [-4.05, -1.45, PI + .52, 0],
    }),
  },

  // Match 4. The best view of the red vehicle belongs to nobody.
  stakeout: {
    cast: ["greg", "player", "kevin", "karen"], props: ["hideout", "tug", "disguise"], music: ["night", 0],
    beats: [
      beat("plant", 2.7, [-.2, .87, 6.65, -.15, .98, -1.2, 48], { move: [.2, 2.15, [-.65, 1.56, 5.35, .65, .96, -1.05, 38]], fx: [tone(.05, 84, 2.6, .03, 96), scrape(.4, 1.4, .06, .92), tone(2.36, 1240, .04, .03, 1500)] }),
      beat("eagle", 4.55, [.94, 1.48, 2.15, 1.74, .95, -2.1, 36], { ...say("UB05_GREG_01", .27), move: [.43, 2.83, [.35, 1.29, 1.23, 1.68, 1.03, -1.86, 36]], sharp: 1.5, fx: [scrape(.2, .2, .1, .5), ...relay(.14), ...relay(4.17)] }),
      beat("suspect", 1.05, [.23, 1.4, -1.3, -2.3, 1.1, .2, 38], { quiet: true, sharp: 1.7, push: .08 }),
      beat("backup", 3.15, [.64, 1.44, .59, 1.48, 1.12, -1.51, 35], { ...say("UB05_GREG_02", .93), quiet: true, sharp: .9, fx: [scrape(.17, .12, .1, .4), tone(.22, 320, .08, .06, 160), scrape(2.12, .12, .12, .4), tone(2.19, 420, .1, .07, 210)] }),
      beat("shuffle", 2.55, [-.42, 1.88, 5.25, .52, .98, -1.2, 41], { move: [.31, 2.23, [.2, 1.47, 4.95, 2.34, .94, -1.5, 39]], fx: [scrape(.23, .49, .13, .6), scrape(1.13, .49, .13, .6), scrape(1.93, .22, .13, .6)] }),
      beat("tug", 3, [.62, 2.04, 1.82, -1.47, 1.42, -4.68, 43], { title: "CART RAVE", fx: [scrape(.1, 2.88, .07, .95), tone(.1, 62, 2.88, .05, 58), tone(1.7, 587, .16, .03), tone(2, 587, .16, .03)] }),
    ],
    tracks: {
      arrive: [[.04, 1.55, 1, "power2.out"]], radio: [[2.84, .1, 1, "none"], [6.87, .1, 0, "none"]],
      drop: [[8.47, .53, 1, "none"]], swap: [[10.42, .31, 1.025, "power2.out"], [10.73, .1, 1]],
      sneak: [[11.68, .49, .4], [12.58, .49, .8], [13.38, .22, .93]], tug: [[14, 3, 1, "none"]],
    },
    moves: {
      greg: [["sink", 0, .27, 2], ["hop", 2.54, .24, .6], ["eye", 6.64, -.37, .49], ["nod", 8.56, .09, .5], ["eye", 8.99, -.36, .35], ["hop", 10.45, .06], ["nod", 10.93, .07, .4]],
      player: [["look", 1.57, -.28, 9.3], ["look", 12.25, -.38, 4.7]],
      kevin: [["look", 1.75, -.3, 4.5], ["look", 7.32, .35, .84], ["look", 12.46, -.5, .8]],
      karen: [["shake", 1.83, .1, .76], ["look", 13, -.4, .8]],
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
      beat("exhibit", 2, [-.3, 2.18, 6.45, 1.13, 1.21, -1.45, 42], { ...say("UB06_EARL_01", .44), move: [.19, 1.63, [.95, 1.7, 4.65, .14, 1.32, -1.1, 35]], fx: [...relay(.2)] }),
      beat("peel", 1.2, [-.34, 1.61, 1.28, -.15, 1.5, -.83, 29], { sharp: .48, fx: [tone(.08, 311, 1.06, .045, 294)] }),
      beat("notMine", 3.05, [-.48, 2.31, 1.46, -1.92, 1.32, -1.75, 40], { ...say("UB06_GARY_01", 1.32), insert: [0, 1.09, [-1.5, 4.13, -.05, -1.82, 1.95, -1.61, 33], .68], move: [1.1, 1.67, [-.2, 1.52, 1.12, -1.78, 1.21, -1.58, 38]], quiet: true, sharp: 1.4, fx: [scrape(.25, .1, .06, .3), scrape(.54, .1, .06, .3), scrape(.83, .22, .07, .3)] }),
      beat("glances", 1.55, [.42, 1.42, 5.15, 1.13, 1.13, -1.45, 44], { quiet: true }),
      beat("someone", 2.5, [1.59, 1.09, 1.4, 1.63, 1.32, -1.65, 28], { ...say("UB06_EARL_02", .24), sharp: 1.36, push: .045 }),
      beat("seal", 2.15, [-3.92, 1.73, 5.16, 1.55, 1.22, 1.24, 48], { ...say("UB06_EARL_03", .11), insert: [0, .74, [3.58, .79, 3.21, 3.85, .61, 2.17, 30], .31], fx: [...siren(.12), ...thud(1.35), ...relay(1.76)] }),
      beat("wrongSide", 3.65, [.52, 1.51, .38, 1.88, 1.13, 3.35, 40], { ...say("UB06_GREG_01", 1.66), move: [1.39, 1.94, [1.21, 1.27, .24, 1.95, 1.21, 3.21, 32]], quiet: true, title: "NIGHT SHIFT", sharp: 1.9, fx: [...[.4, .9, 1.32].flatMap(at => [tone(at, 315, .12, .067, 146), scrape(at, .05, .12, .5)])] }),
    ],
    tracks: {
      lean: [[3.22, .36, 1], [4.42, .39, 0]], turn: [[8.17, .5, 1]],
      barrier: [[11.2, .45, 1.06, "power3.in"], [11.65, .14, .96], [11.79, .16, 1]],
      // The contactor trips first. Both work lamps lose power before the warning circuit takes over.
      trip: [[10.36, .14, 1, "power3.in"]],
      powerLoss: [[10.48, .06, .54], [10.66, .08, 1]],
      red: [[10.82, .12, 1, "none"]], approach: [[9.87, 1.99, 1, "power1.out"]],
      count: [[3.25, .2, -.17], [3.53, .2, 0], [3.82, .2, .17], [4.11, .2, 0]],
    },
    moves: {
      earl: [["bump", .51, .14, .5], ["look", 6.26, -.55, .65], ["look", 6.99, 1.28, .74], ["hop", 11.67, .1]],
      gary: [["nod", 3.34, .09, .26], ["nod", 3.61, .09, .26], ["nod", 3.9, .11, .32], ["shake", 4.44, .13, .8], ["sink", 5.59, .08, .8], ["look", 6.43, .62, 1.22], ["hop", 11.69, .16]],
      kevin: [["look", 6.65, -.62, .95], ["nod", 7.12, .016, .9], ["hop", 11.73, .2]],
      greg: [["bump", 12.69, .45, .4], ["bump", 13.19, .45, .4], ["bump", 13.61, .45, .4], ["eye", 13.94, .4, .3], ["sink", 15.14, .1, 2]],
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
    cast: ["earl", "player", "kevin", "karen", "greg"], props: ["disguise"], music: ["brown", 0],
    beats: [
      beat("active", 2.65, [1.84, 2.48, 6.27, .07, 1.23, -.9, 42], { ...say("UB07_EARL_01", .19), move: [0, 1.88, [.23, 1.37, 5.2, .75, 1.2, -.66, 42]], fx: [...relay(.1)] }),
      beat("interfering", 2.9, [.55, 1.75, 3.7, -1.35, 1.1, -1.4, 43], { ...say("UB07_EARL_02", .21), sharp: 2.4, fx: [.84, 1.18, 1.48].map(at => tone(at, 1600, .1, .035, 2000)) }),
      beat("arrest", 3.45, [.25, 1.02, 1.75, 3.3, 1.32, .35, 33], { ...say("UB07_EARL_03", .32), sharp: 1.58, push: .045 }),
      beat("lineup", 1.15, [-1.6, 1.9, 4.3, -2.32, 1.12, -1.6, 46], { quiet: true, move: [.03, 1.12, [-3.29, 1.55, 3.5, -3.76, 1.13, -1.75, 40]] }),
      beat("meToo", 1.55, [-4.38, 1.5, 1.38, -4.91, 1.12, -2.0, 37], { ...say("UB07_GREG_01", .26), quiet: true, sharp: 1.5 }),
      beat("yes", 1, [.25, 1.02, 1.75, 3.3, 1.32, .35, 31], { quiet: true, sharp: 1.8, fx: [tone(.49, 126, .2, .1, 50)] }),
      beat("challenge", 2.1, [-.5, .85, 3.96, 1.64, 1.14, .1, 48], { move: [.16, 1.36, [1.11, 1.02, 3.78, 1.71, 1.09, .02, 46]], title: "OFFICER EARL", fx: [scrape(.15, .8, .08, .9), tone(.95, 126, .2, .1, 50), ...siren(1.2)] }),
    ],
    tracks: { step: [[12.85, .9, 1, "power2.out"]], red: [[13.9, .1, 1, "none"]] },
    moves: {
      earl: [["bump", 2.04, .29, .5], ["nod", 5.81, .07, .4], ["look", 7.38, .3, .8], ["eye", 11.74, .4, .36], ["nod", 11.98, .14, .48]],
      player: [["flinch", 3.41, .22, .8], ["look", 9.02, -.52, 2.5]],
      kevin: [["flinch", 3.74, .3, .8], ["look", 9.16, -.58, 2.5]],
      karen: [["shake", 4.07, .08, .8], ["look", 9.29, -.61, 2.38]],
      greg: [["look", 9.46, -.47, .41], ["look", 9.97, .37, .85], ["nod", 10.29, .012, 1.1], ["sink", 11.29, .09, 4]],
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
      beat("again", 3, [.25, 1.02, 1.75, 3.3, 1.32, .35, 33], { ...say("UB07_EARL_04", .4), sharp: 1.8 }),
      beat("challenge", 2, [-.5, .85, 3.96, 1.64, 1.14, .1, 48], { move: [.16, 1.36, [1.11, 1.02, 3.78, 1.71, 1.09, .02, 46]], title: "OFFICER EARL", fx: siren(.3) }),
    ],
    tracks: { step: [[3, .9, 1, "power2.out"]], red: [[3.3, .1, 1, "none"]] },
    moves: { earl: [["shake", .3, .07, .6], ["nod", 1.7, .08, .5]], player: [["bump", 3.9, .22, .4]] },
    blocking: c => ({ earl: [3.3, .35, PI/2 + .12, .03*c.step], player: [-.05, -.45, -PI/2 - .1, 0] }),
  },

  // Phase 3. He has been waiting years to use this. So has the hinge.
  codeBrown: {
    cast: ["earl", "greg"], props: ["night", "disguise"], music: ["code", 0],
    beats: [
      beat("whisper", 2, [2.0, 1.04, 1.9, 0, 1.35, -1.4, 26], { ...say("UB08_EARL_01", .49), quiet: true, sharp: 1.6, push: .045 }),
      beat("armor", 1.1, [3.51, .91, .06, .82, 1.16, -1.32, 38], { sharp: 1.04, fx: [scrape(.05, .4, .14, .75), ...thud(.45), ...thud(.58)] }),
      beat("stuck", 3.05, [-2.0, .8, 3.4, 0, 2.0, -1.4, 54], { insert: [.27, 1.04, [-1.42, 2.52, 1.98, 0, 3.44, -1.5, 32], 1], fx: [tone(.05, 190, .55, .08, 420), tone(.6, 420, .1, .07, 300), tone(1.24, 200, .22, .05, 260), tone(1.65, 200, .22, .05, 260), ...thud(2.1), ...relay(2.15), ...relay(2.27), ...relay(2.39), ...relay(2.51), ...siren(2.14)] }),
      beat("gate", 2.35, [.1, 1.62, -3.55, 0, 1.12, -7.4, 42], { ...say("UB08_GREG_01", .19), sharp: 2.2, fx: [scrape(1.53, .6, .13, .85), ...thud(2.15)] }),
      beat("leave", 3.6, [.55, .8, 3.35, 0, 1.85, -1.4, 48], { ...say("UB08_EARL_02", .3), title: "CODE BROWN", move: [.19, 2.82, [1.27, .57, 3.04, 0, 1.78, -1.34, 47]], fx: siren(.1) }),
    ],
    start: { door: 1 },
    tracks: {
      open: [[2, .45, .55, "power3.in"], [3.15, .55, .72], [4.31, .2, .77], [4.67, .2, .72], [5.15, .25, 1, "back.out(1.6)"]],
      red: [[5.24, .2, 1, "none"]], door: [[7.55, .75, 0, "power2.in"]], spin: [[5.4, 6.7, 1, "none"]],
    },
    moves: {
      earl: [["nod", .08, .009, .5], ["nod", 1.36, .02, .65], ["hop", 2.43, .1], ["wheelie", 4.26, .13, .51], ["hop", 4.93, .23, .48], ["nod", 9.15, .05, .5]],
      greg: [["shake", 6.18, .06, .5], ["flinch", 7.41, .3, 3]],
    },
    blocking: () => ({ earl: [0, -1.5, PI, 0], greg: [0, -7.3, PI, 0] }),
  },

  earlLoss: {
    cast: ["earl", "player"], props: ["barrier"], music: ["brown", 0],
    beats: [
      beat("escorted", 2.4, [-1.1, 2.1, 6.9, 1.6, 1.05, 1.6, 42], { insert: [1.48, 2.4, [.31, 1.65, 2.05, 1.97, 1.11, 4.65, 43], 1.5], move: [0, 1.19, [-1.65, 1.58, 7.45, 1.71, 1.03, 2.08, 42]], fx: [scrape(.1, 1.1, .07, .92), ...thud(1.35)] }),
      beat("appeal", 3.65, [.5, 1.08, 3.7, 1.75, 1.15, .1, 31], { ...say("UB09_EARL_01", .28), quiet: true, sharp: 1.5 }),
    ],
    tracks: { out: [[0, 1.05, 1, "power2.out"]], barrier: [[.9, .45, 1.06, "power3.in"], [1.35, .14, .96], [1.49, .16, 1]], off: [[5.35, .69, 1]] },
    moves: { earl: [["hop", 1.39, .08], ["nod", 4.62, .09, .49]], player: [["hop", 1.39, .15], ["sink", 1.86, .09, 4]] },
    blocking: c => ({ earl: [1.7, .1, PI + .25 + 1.1*c.off, 0], player: [1.95, 1.95 + 2.7*c.out, .1, 0] }),
  },

  // He asks for exactly what he denied everyone else.
  earlVictory: {
    cast: ["earl", "kevin", "player", "greg"], props: ["night", "disguise"], music: ["night", 0],
    beats: [
      beat("wreck", 1.95, [-1.75, .81, 3.66, .1, 1.81, -1.5, 49], { quiet: true, fx: [tone(.1, 520, 1.1, .05, 120), scrape(.55, .12, .2, .4), tone(.58, 210, .3, .1, 70), ...thud(1.62)] }),
      beat("dignity", 1.55, [-2.39, 1.25, 2.2, 0, 1.55, -1.5, 45], { quiet: true, sharp: 1.8, fx: [tone(.15, 160, .7, .06, 330), tone(.72, 330, .3, .07, 90), ...thud(1.05), scrape(1.17, .3, .05, .4)] }),
      beat("sitDown", 4.15, [.6, 1.45, 2.35, 0, 1.3, -1.5, 37], { ...say("UB10_EARL_01", .31), move: [.34, 3.42, [.05, 1.15, 1.96, 0, 1.13, -1.31, 35]], sharp: 1.48 }),
      beat("fifteen", 1.1, [-4.35, 1.61, 3.22, -4.35, 1.14, -1.4, 43], { quiet: true, sharp: 2 }),
      beat("sixteen", 1.95, [-.54, 1.36, 1.09, -2.62, 1.12, -.92, 38], { ...say("UB10_KEVIN_01", .47), quiet: true, sharp: 1.6 }),
      beat("clockOut", 1.9, [1.2, 2.2, 5.6, -.6, 1.15, -1.3, 43], { fx: [tone(.7, 880, .5, .05), tone(.85, 1318, .6, .04), scrape(.17, 1.59, .06, .92)] }),
      beat("break", 2.55, [1.7, 1.5, 3.2, 1.2, 1.2, -1.7, 42], { move: [.51, 1.7, [1.15, 1.02, 2.77, 1.19, 1.06, -1.48, 39]], sharp: 1.88, fx: [scrape(.04, .94, .06, .9), tone(1.44, 330, .6, .025, 190), tone(1.97, 1046, .35, .04)] }),
    ],
    start: { open: 1 },
    tracks: {
      sag: [[.05, .53, .85, "power2.in"], [.58, .17, .74], [.75, .4, .8], [2.07, .58, .3], [2.69, .31, 1, "power2.in"]], open: [[.53, .87, .3, "bounce.out"], [1.46, .16, .22]],
      near: [[8.72, .61, 1, "power2.out"]], leave: [[10.83, 1.76, 1, "power1.in"]], join: [[12.64, .97, 1, "power2.out"]],
    },
    moves: {
      earl: [["hop", .57, .14], ["wheelie", 2.07, .17, .82], ["sink", 2.98, .1, 16], ["eye", 3.55, .4, .4], ["nod", 5.77, .06, .5], ["look", 13.62, .49, 2]],
      kevin: [["hop", 1.64, .1], ["look", 7.6, -1.12, .37], ["nod", 9.41, .084, .5], ["bounce", 10.06, .04, .52]],
      player: [["hop", 1.68, .1], ["look", 7.85, .47, .88]],
      greg: [["hop", .61, .2], ["shake", 3.07, .1, .8], ["look", 10.94, -.35, 1.14], ["sink", 13.71, .1, 3], ["look", 13.91, -.45, 2]],
    },
    blocking: c => ({
      earl: [0, -1.5, PI + .06, .05*c.sag],
      kevin: [-3.35 + .76*c.near - .6*c.leave, -1.15 + .2*c.near + 4.6*c.leave, PI + .5 + .3*c.near - .7*c.leave, 0],
      player: [-5.66, -1.65 + 5.4*c.leave, PI + .3 - .2*c.leave, 0],
      greg: [3.9 - 1.5*c.join, -2.9 + 1.0*c.join, PI - .5 + .35*c.join, 0],
    }),
  },

  // Aftermath. Karen reads the paperwork. That is how you know it is serious.
  paperTrail: {
    cast: ["karen", "gary", "kevin"], props: ["monitor", "copier", "evidence", "roster", "tug"], music: ["night", 0],
    beats: [
      beat("wentIn", 2.5, [-1.0, 2.4, 1.2, .42, 1.9, -4.2, 41], { ...say("UB11_KAREN_01", .55), fx: [tone(.05, 84, 2.4, .03, 90), ...relay(.3)] }),
      beat("cameOut", 1.9, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { ...say("UB11_KAREN_02", .4), insert: [.73, 1.9, [.3, 1.5, -3.96, 1.25, 1.36, -1.25, 48], 1.4], quiet: true, fx: [...relay(.25)] }),
      beat("notices", 1.15, [2.95, 1.72, -3.84, 1.25, 1.18, -1.53, 47], { quiet: true, sharp: 1.4, push: .06 }),
      beat("copies", 2.45, [2.75, 2.3, 1.0, 3.05, .95, -2.2, 40], { insert: [1.19, 2.45, [2.14, 1.85, -3.07, 3.02, .8, -2.59, 28], .38], fx: [scrape(.15, 1.06, .08, .93), tone(.15, 340, .98, .035, 420), scrape(1.27, .4, .1, .7)] }),
      beat("wrongBanana", 3.45, [-4.05, 1.36, 1.55, -4.73, 1.2, -1.7, 36], { ...say("UB11_GARY_01", .81), quiet: true, sharp: 1.5, move: [.25, 2.49, [-4.72, 1.41, 1.12, -4.22, 1.17, -1.77, 41]] }),
      beat("roster", 2.4, [-6.05, 1.75, -1.67, -6.05, 1.75, -4.28, 40], { quiet: true, sharp: .58, move: [.43, 1.36, [-6.05, 1.19, -2.24, -6.05, 1.19, -4.28, 37]], fx: [tone(.72, 311, 1.64, .045, 294)] }),
      beat("tug", 3.25, [-1.0, 1.25, 1.12, 1.1, .87, 5.5, 42], { move: [.16, 2.74, [.35, .74, 1.21, -1.42, .73, 5.5, 38]], title: "CHAPTER 2 COMPLETE", fx: [scrape(.1, 3, .07, .95), tone(.1, 62, 3, .05, 56), tone(1.27, 587, .16, .03), tone(1.57, 587, .16, .03)] }),
    ],
    tracks: {
      out: [[2.64, .01, 1, "none"]], back: [[4.38, .66, 1]], copy: [[5.7, 1.06, 1, "none"]], page: [[6.82, .4, 1, "power2.out"]],
      sit: [[10.54, .66, 1]], there: [[5.55, .01, 1, "none"]], tug: [[13.85, 3.25, 1, "none"]],
    },
    screen: c => c.out ? "exit" : "entry",
    moves: {
      karen: [["nod", .7, .04, .6], ["flinch", 3.59, .16, .64], ["look", 4.33, -1.27, 1.35]],
      gary: [["look", 8.02, .44, .72], ["nod", 8.92, .06, .45], ["shake", 10.58, .073, .76], ["sink", 10.71, .11, 8]],
      kevin: [["look", 1.37, -.4, 1]],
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

export function nightSceneProps(id, context = {}) {
  // Match four opens with Stakeout. Its retry card comes after the swap.
  if (id === "nightTravel" && context.matchIndex >= 3) return ["disguise"];
  return nightScenes[id].props ?? [];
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
      ...controls, t, still, id: shot.id, elapsed, ...frameNight(shot, elapsed, steady || still),
      alarm: controls.red ? controls.red*(flashes ? .5 + .5*Math.sin(t*15) : .5) : 0,
      screen: scene.screen?.(controls) ?? "",
      poses: applyMoves(scene.blocking(controls), scene.moves, t, still),
    };
  }
  return { shots, length, renderAt, dispose: () => timeline.kill() };
}
