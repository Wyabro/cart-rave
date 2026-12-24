// Direction for Chapter 2 after the opening. Each scene is a beat table, a few
// eased controls and the blocking they drive. Everything is a function of
// scene time, so a seek, a replay and an export draw the same frame.
import { gsap } from "gsap";
import { creep } from "./cupActing.js";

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
/** @typedef {{id:string, duration:number, camera:number[], line:string, at:number, title:string, fx:Array<Array<string|number>>, sharp?:number, push?:number}} NightBeat */
/** @type {(id:string, duration:number, camera:number[], options?:Partial<NightBeat>) => NightBeat} */
const beat = (id, duration, camera, options = {}) => ({ id, duration, camera, line: "", at: 0, title: "", fx: [], ...options });
const say = (line, at = .3) => ({ line, at });
// Sound effects. A tone falls or rises to `end`. A scrape is filtered noise.
const tone = (at, hz, seconds, level, end = hz) => ["tone", at, hz, seconds, level, end];
const scrape = (at, seconds, level, damping) => ["scrape", at, seconds, level, damping];
const thud = at => [tone(at, 138, .32, .2, 36), scrape(at, .16, .22, .45)];
const siren = at => [0, .32, .64].map((d, i) => tone(at + d, i % 2 ? 620 : 880, .26, .07, i % 2 ? 600 : 860));
const relay = at => [tone(at, 1480, .05, .07, 620), scrape(at, .07, .08, .35)];

/**
 * @typedef {{cast:string[], props?:string[], beats:NightBeat[], music?:[string,number],
 *   tracks?:Record<string,Array<[number,number,number,string?]>>, start?:Record<string,number>,
 *   screen?:(c:Record<string,number>)=>string, blocking:(c:Record<string,number>)=>Record<string,number[]>}} NightScene
 */
/** @type {Record<string,NightScene>} */
export const nightScenes = {
  // Match 1. The better the equipment, the worse the picture.
  enhance: {
    cast: ["earl", "kevin", "karen", "player"], props: ["monitor"], music: ["night", 0],
    beats: [
      beat("footage", 2.9, [-.2, 2.5, 4.4, 0, 1.75, -4.2, 38], { ...say("UB02_EARL_01", .45), fx: [tone(.05, 84, 2.6, .03, 96), ...relay(.2)] }),
      beat("worse", 1.9, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { ...say("UB02_EARL_02", .3), fx: [...relay(.95), tone(.98, 310, .3, .07, 520)] }),
      beat("worst", 1.6, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { fx: [...relay(.35), tone(.38, 210, .4, .08, 330), ...relay(.95), tone(.98, 130, .4, .08, 190)] }),
      beat("goodSide", 2.3, [-.25, 1.5, -3.75, -.72, 1.16, -.9, 38], { ...say("UB02_KEVIN_01", .35), sharp: 1.5, push: .05 }),
      beat("sixteen", 2.9, [.35, 1.5, -4.2, 1.75, 1.24, -1.7, 43], { ...say("UB02_EARL_03", .5), sharp: 1.6, push: .06 }),
      beat("reaction", 2.4, [-2.05, 1.55, -3.75, -2.75, 1.1, -.5, 42], { title: "NIGHT SHIFT", sharp: 1.8, fx: [tone(1.1, 1046, .3, .03)] }),
    ],
    start: { picture: 0 },
    tracks: {
      picture: [[3.85, .01, 1, "none"], [5.15, .01, 2, "none"], [5.75, .01, 3, "none"]],
      lean: [[6.5, .5, 1], [8.3, .5, 0]],
      point: [[8.9, .4, 1, "back.out(1.6)"]],
      turn: [[12.3, .7, 1]],
    },
    screen: c => "footage" + Math.round(c.picture),
    blocking: c => ({
      earl: [1.75, -1.7, .48 - .1*c.point, .03*c.point],
      kevin: [-.72, -.65 - .3*c.lean, .04, 0],
      player: [-2.75, -.35, -.18 - .3*c.turn, 0],
      karen: [3.75, .1, .34, 0],
    }),
  },

  // Match 2. Gary has a new job and one question.
  binder: {
    cast: ["gary", "earl", "kevin", "player"], props: ["monitor", "binder"], music: ["night", 6.4],
    beats: [
      beat("reassigned", 3.3, [.95, 1.95, 2.9, -2.05, 1.15, -1.5, 42], { ...say("UB03_GARY_01", 1.25), fx: [scrape(.1, 1.3, .1, .9), tone(1.2, 126, .16, .08, 52)] }),
      beat("binder", 2.1, [.25, 1.46, -1.62, -1.35, 1.12, -1.62, 34], { fx: [scrape(.25, .3, .09, .6), tone(.5, 190, .1, .07, 90)], sharp: .8 }),
      beat("still", 3.6, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { ...say("UB03_EARL_01", .5), fx: [.4, 1.1, 1.8, 2.5].map(at => tone(at, 940, .035, .035, 700)) }),
      beat("question", 2.8, [-.75, 1.55, -4.2, -1.75, 1.06, -2.15, 43], { ...say("UB03_GARY_02", .75), sharp: 1.3, push: .08 }),
      beat("answer", 2.5, [2.5, 1.5, -2.75, 3.35, 1.12, .3, 40], { ...say("UB03_KEVIN_01", .55), sharp: 1.5 }),
      beat("lunch", 2.4, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { title: "NIGHT SHIFT", fx: [...relay(.2), tone(.7, 311, 1.2, .045, 294)] }),
    ],
    tracks: {
      enter: [[0, 1.35, 1, "power2.out"]], up: [[2.5, .45, 1, "back.out(1.4)"], [5.45, .01, 0, "none"]],
      clock: [[5.7, 2.6, 3, "steps(3)"]],
      close: [[8.75, .5, 1, "power2.out"]], sweat: [[11.8, .4, 1]], zoom: [[14.5, .01, 1, "none"]],
    },
    screen: c => c.zoom ? "lunch" : "still" + Math.round(c.clock),
    blocking: c => ({
      gary: c.close ? [-1.75, -1.25 - .75*c.close, -.12, .02*c.close] : [-7.4 + 4.75*c.enter, -1.62, -PI/2, 0],
      earl: [1.35, -1.7, .75 - .35*c.clock/3, 0],
      kevin: [3.35, .55 + .14*c.sweat, .2, 0],
      player: [5.05, 1.35, .42, 0],
    }),
  },

  // Match 3. Every sensor in the catalogue, all pointed at one cart.
  motionSensor: {
    cast: ["kevin", "earl", "karen", "player"], props: ["sensors"], music: ["night", 12.8],
    beats: [
      beat("permit", 3, [.7, 2.35, 5.9, .1, 1.2, -1.3, 42], { ...say("UB04_EARL_01", .45), fx: [tone(.05, 84, 2.6, .03, 96), ...relay(.2)] }),
      beat("hold", 2.3, [.2, 1.42, 3.25, 0, 1.12, -.4, 34], { sharp: 1.4, push: .07, fx: [.2, .75, 1.3, 1.85].map(at => tone(at, 1240, .03, .04)) }),
      beat("squeak", 1.3, [-1.75, .52, 1.75, -.7, .34, .2, 30], { sharp: .8, fx: [tone(.55, 1900, .2, .1, 2500), scrape(.55, .14, .05, .3)] }),
      beat("rolling", 2.5, [-.9, 1.95, 4.7, .35, 1.35, -1.5, 44], { ...say("UB04_EARL_02", .5), fx: [...relay(.02), ...siren(.08), ...siren(1.1)] }),
      beat("breathed", 2.3, [-3.05, 1.5, 1.7, -4.05, 1.12, -1.3, 38], { ...say("UB04_KAREN_01", .4), sharp: 1.5 }),
      beat("caught", 2.4, [.45, 1.5, 3.5, -1.15, 1.1, -.55, 42], { title: "SUNDIAL STATION", sharp: 2, fx: [tone(.3, 196, .5, .05, 98)] }),
    ],
    tracks: {
      inch: [[5.85, .18, 1, "power1.out"]], red: [[6.6, .08, 1, "none"]], swivel: [[6.62, .4, 1, "back.out(1.7)"]],
      charge: [[6.8, .8, 1, "power2.out"]], turn: [[12, .6, 1]],
    },
    blocking: c => ({
      kevin: [0, -.45 + .035*c.inch, PI, 0],
      earl: [3.15 - .75*c.charge, -1.55 + .2*c.charge, PI - .95, .03*c.charge],
      player: [-2.15, -.75, PI + .3 - .3*c.turn, 0],
      karen: [-4.05, -1.45, PI + .52, 0],
    }),
  },

  // Match 4. The best view of the red vehicle belongs to nobody.
  stakeout: {
    cast: ["greg", "player", "kevin", "karen"], props: ["hideout", "tug", "spare"], music: ["night", 3.2],
    beats: [
      beat("plant", 2.8, [-.9, 2.3, 5.5, -.35, 1.05, -1.3, 44], { fx: [tone(.05, 84, 2.6, .03, 96), scrape(.4, 1.4, .06, .92)] }),
      beat("eagle", 4.1, [.95, 1.62, 1.6, 1.98, 1.22, -2.2, 34], { ...say("UB05_GREG_01", .4), sharp: 1.5, fx: [...relay(.15), ...relay(3.75)] }),
      beat("suspect", 1.8, [-.75, 1.52, -2.0, -2.3, 1.1, .2, 38], { sharp: 1.7, push: .05 }),
      beat("backup", 2.9, [1.15, 1.52, 1.0, 1.98, 1.2, -2.2, 32], { ...say("UB05_GREG_02", 1), sharp: 1.4, fx: [scrape(.45, .12, .12, .4), tone(.5, 320, .08, .06, 160)] }),
      beat("tug", 3.4, [-.75, 2.7, 2.5, -.55, .95, -5, 46], { title: "CART RAVE", fx: [scrape(.1, 3.1, .07, .95), tone(.1, 62, 3.1, .05, 58), tone(1.5, 587, .16, .03), tone(1.8, 587, .16, .03)] }),
    ],
    tracks: {
      arrive: [[.2, 1.7, 1, "power2.out"]], radio: [[2.95, .1, 1, "none"], [6.6, .1, 0, "none"]],
      stache: [[8.75, .2, 1, "bounce.out"]], swap: [[9.1, .3, 1, "bounce.out"]], tug: [[11.6, 3.4, 1, "none"]],
    },
    blocking: c => ({
      greg: [1.98, -2.3, PI + .3, 0],
      player: [-4.5 + 2.2*c.arrive, 1.0 - .75*c.arrive, -1.08, 0],
      kevin: [-6.4 + 2.3*c.arrive, 2.0 - .7*c.arrive, -1.15, 0],
      karen: [-5.8 + 2.1*c.arrive, -1.2, -1.45, 0],
    }),
  },

  // Match 5. The first real clue, handled by the wrong department.
  lockdown: {
    cast: ["earl", "gary", "kevin", "greg"], props: ["evidence", "barrier"], music: ["brown", 0],
    beats: [
      beat("exhibit", 2.6, [.15, 2.05, 4.9, -.05, 1.25, -1.5, 40], { ...say("UB06_EARL_01", .5), fx: [...relay(.2)] }),
      beat("peel", 2, [-.15, 1.62, .85, -.15, 1.42, -1.1, 30], { sharp: .9, push: .1, fx: [tone(.2, 311, 1.6, .045, 294)] }),
      beat("notMine", 2.7, [-.85, 1.5, .95, -2.05, 1.16, -1.75, 38], { ...say("UB06_GARY_01", .45), sharp: 1.4 }),
      beat("someone", 2.8, [.55, 1.5, 1.2, 1.85, 1.4, -1.65, 39], { ...say("UB06_EARL_02", .45), sharp: 1.5, push: .06 }),
      beat("seal", 2.6, [.25, 1.75, 5.95, 1.35, 1.2, .6, 40], { ...say("UB06_EARL_03", .25), fx: [...siren(.3), ...thud(1.15)] }),
      beat("wrongSide", 2.9, [.4, 1.62, .55, 1.9, 1.12, 3.9, 42], { ...say("UB06_GREG_01", .65), title: "NIGHT SHIFT", sharp: 1.9 }),
    ],
    tracks: {
      lean: [[4.7, .4, 1]], turn: [[7.4, .4, 1]], barrier: [[10.85, .45, 1.06, "power3.in"], [11.3, .14, .96], [11.44, .16, 1]],
      red: [[10.4, .1, 1, "none"]], outside: [[12.65, .01, 1, "none"]],
    },
    blocking: c => ({
      earl: [1.85, -1.75, PI - .55 + .2*c.turn, .02*c.turn],
      gary: [-2.05, -1.95, PI + .62 - .1*c.lean, .03*c.lean],
      kevin: [4.0, -2.9, PI - .5, 0],
      greg: [c.outside ? 1.9 : 9, 4.05, .3, 0],
    }),
  },

  // Boss introduction. Everybody is a suspect, including the undercover one.
  arrest: {
    cast: ["earl", "player", "kevin", "karen", "greg"], music: ["brown", 0],
    beats: [
      beat("active", 2.8, [2.6, 2.35, 5.9, .2, 1.15, -.9, 43], { ...say("UB07_EARL_01", .4), fx: [...relay(.1)] }),
      beat("interfering", 2.8, [.55, 1.75, 3.7, -1.35, 1.1, -1.4, 43], { ...say("UB07_EARL_02", .3), sharp: 2.4 }),
      beat("arrest", 2.8, [.25, 1.42, 1.75, 3.3, 1.42, .35, 37], { ...say("UB07_EARL_03", .4), sharp: 1.8, push: .07 }),
      beat("meToo", 1.7, [-3.85, 1.5, 1.35, -5.0, 1.12, -2.0, 37], { ...say("UB07_GREG_01", .5), sharp: 1.5 }),
      beat("challenge", 2.9, [-1.2, 2.35, 3.2, 1.7, 1.15, .1, 44], { title: "OFFICER EARL", fx: [scrape(.15, .8, .08, .9), tone(.95, 126, .2, .1, 50), ...siren(1.5)] }),
    ],
    tracks: { slip: [[8.75, .2, 1, "power2.out"]], step: [[10.2, .9, 1, "power2.out"]], red: [[11.4, .1, 1, "none"]] },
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
    cast: ["earl", "player"], music: ["brown", 8.4],
    beats: [
      beat("again", 2.8, [.25, 1.42, 1.75, 3.3, 1.42, .35, 37], { ...say("UB07_EARL_04", .3), sharp: 1.8 }),
      beat("challenge", 2, [-1.2, 2.35, 3.2, 1.7, 1.15, .1, 44], { title: "OFFICER EARL", fx: siren(.3) }),
    ],
    tracks: { step: [[2.8, .9, 1, "power2.out"]], red: [[3.1, .1, 1, "none"]] },
    blocking: c => ({ earl: [3.3, .35, PI/2 + .12, .03*c.step], player: [-.05, -.45, -PI/2 - .1, 0] }),
  },

  // Phase 3. He has been waiting years to use this.
  codeBrown: {
    cast: ["earl", "greg"], props: ["night"], music: ["brown", 13.1],
    beats: [
      beat("armor", 2.5, [2.6, 1.5, 2.5, 0, 1.35, -1.4, 41], { ...say("UB08_EARL_01", 1), fx: [scrape(.15, .5, .14, .75), ...thud(.62), ...thud(.78)] }),
      beat("lights", 2.3, [-2.0, .85, 3.4, 0, 2.05, -1.4, 48], { fx: [tone(.15, 190, .7, .08, 620), ...relay(.5), ...relay(.75), ...relay(1), ...relay(1.25), ...siren(1.3)] }),
      beat("gate", 2.4, [.1, 1.62, -3.55, 0, 1.12, -7.4, 42], { ...say("UB08_GREG_01", .25), sharp: 2.2, fx: [scrape(1.35, .6, .13, .85), ...thud(1.95)] }),
      beat("leave", 3.3, [.55, .8, 3.35, 0, 1.85, -1.4, 48], { ...say("UB08_EARL_02", .45), title: "CODE BROWN", push: .05, fx: siren(.1) }),
    ],
    start: { door: 1 },
    tracks: {
      open: [[.15, 2.35, .55, "power2.inOut"], [2.6, 1.5, 1, "power2.inOut"]], swell: [[.6, .5, 1, "back.out(2)"]],
      red: [[.1, .2, 1, "none"]], door: [[6.05, .75, 0, "power2.in"]], spin: [[3.6, 6.9, 1, "none"]],
    },
    blocking: () => ({ earl: [0, -1.5, PI, 0], greg: [0, -7.5, PI, 0] }),
  },

  earlLoss: {
    cast: ["earl", "player"], props: ["barrier"], music: ["brown", 0],
    beats: [
      beat("escorted", 1.5, [-1.1, 2.1, 6.9, 1.6, 1.05, 1.6, 42], { fx: [...thud(.75)] }),
      beat("appeal", 3.3, [.5, 2.15, 3.7, 1.75, 1.15, .1, 40], { ...say("UB09_EARL_01", .25), sharp: 1.7, push: .06 }),
    ],
    tracks: { barrier: [[.25, .45, 1.06, "power3.in"], [.7, .14, .96], [.84, .16, 1]] },
    blocking: () => ({ earl: [1.7, .1, PI + .25, 0], player: [3.0, 4.2, .3, 0] }),
  },

  // He asks for exactly what he denied everyone else.
  earlVictory: {
    cast: ["earl", "kevin", "player", "greg"], props: ["night"], music: ["night", 12.8],
    beats: [
      beat("wreck", 2.4, [-1.75, 1.35, 3.5, .1, 1.7, -1.5, 49], { fx: [tone(.1, 520, 1.1, .05, 120), scrape(.9, .12, .2, .4), tone(.92, 210, .3, .1, 70)] }),
      beat("sitDown", 3.3, [.6, 1.45, 2.35, 0, 1.3, -1.5, 37], { ...say("UB10_EARL_01", .4), sharp: 1.6 }),
      beat("sixteen", 2.3, [-1.9, 1.5, 1.9, -3.05, 1.12, -.9, 38], { ...say("UB10_KEVIN_01", .45), sharp: 1.6 }),
      beat("clockOut", 2.6, [1.2, 2.2, 5.6, -.6, 1.15, -1.3, 43], { fx: [tone(.7, 880, .5, .05), tone(.85, 1318, .6, .04), scrape(.4, 1.6, .06, .92)] }),
    ],
    start: { open: 1, swell: 1 },
    tracks: { sag: [[.1, 1.2, 1, "bounce.out"]], open: [[.9, .9, .3, "bounce.out"]], swell: [[.2, 2, 0]], leave: [[8.3, 2.3, 1, "power1.in"]] },
    blocking: c => ({
      earl: [0, -1.5, PI + .06, .05*c.sag],
      kevin: [-3.05, -1.15 + .9*c.leave, PI + .5 - .35*c.leave, 0],
      player: [-4.75, -1.7 + 2.1*c.leave, PI + .3, 0],
      greg: [3.7, -2.7, PI - .5, 0],
    }),
  },

  // Aftermath. Karen reads the paperwork. That is how you know it is serious.
  paperTrail: {
    cast: ["karen", "gary", "kevin"], props: ["monitor", "copier", "evidence", "roster", "tug"], music: ["night", 0],
    beats: [
      beat("wentIn", 3.1, [-1.0, 2.4, 1.2, .42, 1.9, -4.2, 41], { ...say("UB11_KAREN_01", .75), fx: [tone(.05, 84, 2.8, .03, 90), ...relay(.3)] }),
      beat("cameOut", 3.1, [0, 2.3, -1.15, 0, 2.3, -4.2, 43], { ...say("UB11_KAREN_02", 1), fx: [...relay(.25)] }),
      beat("notices", 1.9, [.3, 1.5, -4.1, 1.25, 1.05, -1.25, 43], { sharp: 1.4, push: .09 }),
      beat("copies", 2.8, [2.75, 2.3, 1.0, 3.05, .95, -2.2, 40], { fx: [scrape(.35, 1.5, .08, .93), tone(.35, 340, 1.4, .035, 420), scrape(1.9, .4, .1, .7)] }),
      beat("wrongBanana", 3.5, [-4.05, 1.55, 1.55, -4.35, 1.2, -1.7, 41], { ...say("UB11_GARY_01", .5), sharp: 1.6, push: .06 }),
      beat("roster", 2.9, [-6.05, 1.75, -1.75, -6.05, 1.75, -4.1, 40], { sharp: 1.2, push: .12, fx: [tone(.9, 311, 1.7, .045, 294)] }),
      beat("tug", 3.7, [-1.0, 1.75, .3, .15, 1.15, 6, 46], { title: "CHAPTER 2 COMPLETE", fx: [scrape(.1, 3.3, .07, .95), tone(.1, 62, 3.4, .05, 56), tone(1.6, 587, .16, .03), tone(1.9, 587, .16, .03)] }),
    ],
    tracks: {
      out: [[3.35, .01, 1, "none"]], back: [[6.3, .4, 1]], copy: [[8.45, 1.5, 1, "none"]], page: [[10, .5, 1, "power2.out"]],
      sit: [[11.2, .4, 1]], there: [[8.1, .01, 1, "none"]], tug: [[17.3, 3.7, 1, "none"]],
    },
    screen: c => c.out ? "exit" : "entry",
    blocking: c => c.there
      ? { karen: [1.15, -1.25, -1.1, 0], gary: [-4.0, -1.95, PI - .42, .02*c.sit], kevin: [-1.7, -.5, PI + .2, 0] }
      : { karen: [1.25, -1.55, .3 + .1*c.back, 0], gary: [-4.0, -1.95, PI - .42, 0], kevin: [-5.4, 1.4, .3, 0] },
  },

  // A retry or a second visit. The crew rolls out of the lift and starts.
  nightTravel: {
    cast: ["player", "karen", "kevin", "greg"], music: ["night", 6.4],
    beats: [beat("arrival", 2.4, [1.15, 1.75, 4.7, -.1, 1.15, -2.2, 42], { fx: [tone(.02, 1046, .4, .05), scrape(.1, 1.5, .1, .9)] })],
    start: { door: 1 },
    tracks: { roll: [[.1, 2.2, 1, "power2.out"]] },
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

/** Builds the paused timeline and samples it at any scene time. */
export function directNight(id, steady = false, flashes = true) {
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
    const [x, y, z, a, b, d] = shot.camera;
    const camera = steady || !shot.push ? shot.camera : creep(shot.camera, elapsed/shot.duration, shot.push);
    const range = Math.hypot(x-a, y-b, z-d);
    return {
      ...controls, t, id: shot.id, elapsed, camera,
      focus: shot.sharp ? [range, shot.sharp, 4] : null,
      alarm: controls.red ? controls.red*(flashes ? .5 + .5*Math.sin(t*15) : .5) : 0,
      screen: scene.screen?.(controls) ?? "",
      poses: scene.blocking(controls),
    };
  }
  return { shots, length, renderAt, dispose: () => timeline.kill() };
}
