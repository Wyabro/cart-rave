/**
 * piles.mjs — What fills each basket from its floor up to the scene on top.
 *
 * A pile is a ring of small toys stacked against the walls, because that is all
 * the holes show. Each piece is about .1 across, centered, with its best side on +Z.
 */
import * as THREE from "three";
import { Prop, ball, box, dome, drum, heart, lathe, letters, pill, ring, slab, star, tube } from "./kit.mjs";

const PI = Math.PI, HALF = PI / 2, TAU = PI * 2;
const around = (n, draw) => { for (let i = 0; i < n; i++) draw(i * TAU / n, i); };
const each = (list, draw) => list.map(c => p => draw(p, c));

/** The inside of the cart's basket: half length and half width at a height above its floor. */
const wall = h => [.355 + .12 * h, .234 + .1 * h];

// ---------------------------------------------------------------- pieces

const orange = p => { p.add(ball(.05, 14, 10), "orange"); p.add(ball(.017, 8, 6), "green", [.01, .05, .004], [0, 0, .3], [1.3, .3, .8]); };
const berry = p => {
  p.add(lathe([[0, -.052], [.02, -.04], [.046, .012], [.036, .034], [0, .038]], .014, 12), "red");
  for (const [x, y] of [[-.02, .012], [.02, .012], [0, -.01], [-.014, -.026], [.014, -.026]]) p.add(ball(.0045, 5, 4), "butter", [x, y, .042 - (.012 - y) * .36]);
  around(5, a => p.add(ball(.017, 6, 5), "green", [Math.sin(a) * .02, .037, Math.cos(a) * .02], [0, a, 0], [.7, .35, 1.4]));
};
const coin = (p, c = "gold") => { p.add(drum(.049, .049, .016, .004, 18), c, [0, 0, -.008], [HALF, 0, 0]); p.add(ring(.037, .004, 18, 5), "orange", [0, 0, .008]); p.add(slab(star(.024, .012), .008, .002), "orange", [0, 0, .008]); };
const gem = (p, c) => p.add(lathe([[0, -.05], [.046, .012], [.03, .036], [0, .036]], 0, 6), c);
const can = (p, c, band = "cream") => { p.add(drum(.036, .036, .1, .005, 16), c, [0, -.05, 0]); p.add(drum(.0375, .0375, .044, .002, 16), band, [0, -.02, 0]); p.add(ring(.034, .005, 16, 6), "silver", [0, .048, 0], [HALF, 0, 0]); };
const cookie = p => { p.add(drum(.05, .05, .024, .01, 16), "tan", [0, 0, -.012], [HALF, 0, 0]); for (const [x, y] of [[-.02, .02], [.016, .026], [.028, -.008], [-.004, -.004], [-.026, -.018], [.01, -.03]]) p.add(ball(.0085, 6, 5), "choc", [x, y, .012]); };
const boulder = (p, c, dent) => { p.add(ball(.054, 11, 8), c, [0, 0, 0], [.3, .5, 0], [1.08, .9, 1]); if (dent) for (const [x, y, r] of [[-.018, .014, .014], [.022, -.006, .01], [-.006, -.024, .008]]) p.add(ring(r, r * .35, 10, 5), dent, [x, y, .05 - r * .35], [-y * 12, x * 12, 0]); };
const block = (p, c, w = .11, h = .066, d = .07) => p.add(box(w, h, d, .01), c);
const starPiece = c => p => p.add(slab(star(.056, .03), .034, .01), c);

const PIECES = {
  "breakfast-of-champions": { core: "brown", pieces: [
    ...each(["orange", "yellow", "hot", "lime", "aqua", "tan"], (p, c) => p.add(ring(.034, .018, 16, 8), c)),
    p => { p.add(box(.1, .1, .026, .012), "brown"); for (const k of [-.034, 0, .034]) { p.add(box(.1, .015, .038, .005, 1), "tan", [0, k, 0]); p.add(box(.015, .1, .038, .005, 1), "tan", [k, 0, 0]); } },
    orange,
    p => p.add(ball(.05, 14, 10), "cream", [0, 0, 0], [0, 0, .3], [.86, 1.08, .86]),
    berry,
    p => { p.add(ball(.052, 14, 9), "tan", [0, 0, 0], [0, 0, 0], [1.15, .8, 1]); p.add(ball(.02, 8, 6), "butter", [0, .024, .034], [-.6, 0, .4], [1.7, .4, .5]); },
  ] },
  "night-shift": { core: "slate", pieces: [
    ...each(["clay", "orange"], (p, c) => { block(p, c); for (const x of [-.03, 0, .03]) p.add(drum(.009, .009, .004, .001, 8), "ink", [x, 0, .033], [HALF, 0, 0]); }),
    p => { p.add(ring(.036, .016, 18, 8), "yellow", [0, 0, 0], [0, 0, 0], [1, 1, 1.4]); p.add(ring(.024, .008, 14, 6), "tan", [0, 0, .008]); },
    p => { p.add(box(.1, .014, .1, .006), "ink", [0, -.045, 0]); for (const [a, b, r, c] of [[-.04, -.01, .038, "orange"], [-.01, .016, .027, "white"], [.016, .054, .019, "orange"]]) p.add(drum(r, r * .66, b - a, .003, 14), c, [0, a, 0]); },
    p => { p.add(drum(.05, .05, .034, .006, 6), "silver", [0, 0, -.017], [HALF, 0, 0]); p.add(drum(.023, .023, .006, .001, 14), "ink", [0, 0, .013], [HALF, 0, 0]); },
    p => boulder(p, "grey"),
    p => can(p, "aqua", "white"),
    p => { block(p, "yellow", .11, .07, .06); for (const x of [-.034, .002, .038]) p.add(slab([[-.017, -.034], [0, -.034], [.017, .034], [0, .034]], .006, .001), "ink", [x - .002, 0, .03]); },
    p => { p.add(dome(.05, 16, 7), "yellow", [0, -.018, 0]); p.add(drum(.058, .058, .01, .004, 18), "yellow", [0, -.024, .004]); p.add(ring(.051, .006, 14, 5, PI), "orange", [0, -.018, 0], [0, HALF, 0]); },
  ] },
  "clean-up": { core: "sky", pieces: [
    ...each(["white", "white", "sky", "white"], (p, c) => { p.add(ball(.05, 14, 9), c); p.add(ball(.026, 9, 6), c === "sky" ? "white" : "sky", [.034, .032, .012]); }),
    p => { block(p, "yellow", .11, .05, .07); p.at([0, .032, 0], [0, 0, 0], 1, q => block(q, "green", .11, .022, .07)); for (const [x, y] of [[-.03, .006], [.006, -.01], [.034, .008]]) p.add(ball(.007, 6, 4), "orange", [x, y, .034], [0, 0, 0], [1, 1, .3]); },
    ...each(["pink", "mint"], (p, c) => { p.add(box(.11, .066, .05, .024, 3), c); p.add(box(.07, .032, .008, .004, 2), "white", [0, 0, .024]); }),
    p => { p.add(ball(.044, 14, 9), "yellow", [0, -.016, 0], [0, 0, 0], [1.05, .8, 1.05]); p.add(ball(.031, 12, 8), "yellow", [0, .028, .008]); p.add(ball(.011, 8, 5), "orange", [0, .02, .04], [0, 0, 0], [1.3, .5, 1]); p.pair((q, s) => q.add(ball(.0052, 6, 5), "ink", [s * .013, .034, .036])); },
    p => { p.add(drum(.033, .03, .07, .008, 14), "aqua", [0, -.05, 0]); p.add(drum(.014, .013, .022, .003, 10), "white", [0, .02, 0]); p.add(box(.04, .014, .02, .005), "hot", [0, .046, .006]); },
    p => { p.add(ring(.033, .019, 16, 8), "white", [0, 0, 0], [0, 0, 0], [1, 1, 1.7]); p.add(ring(.018, .006, 12, 5), "tan", [0, 0, .024]); },
  ] },
  "desert-loot": { core: "sand", pieces: [
    ...each(["sand", "peach"], (p, c) => boulder(p, c)),
    p => { let y = -.05; for (const [r, h, c] of [[.052, .034, "clay"], [.046, .022, "sand"], [.044, .044, "clay"]]) { p.add(drum(r, r * .95, h, .006, 9), c, [0, y, 0]); y += h; } },
    coin,
    ...each(["purple", "aqua", "hot"], gem),
    p => { p.add(lathe([[0, -.05], [.026, -.05], [.05, -.008], [.03, .03], [.036, .046], [0, .046]], .01, 14), "clay"); p.add(ring(.0465, .006, 16, 6), "aqua", [0, -.006, 0], [HALF, 0, 0]); },
    p => { p.add(ball(.048, 14, 9), "green"); around(8, a => p.add(pill(.008, .05, 5), "forest", [Math.sin(a) * .043, 0, Math.cos(a) * .043])); p.add(ball(.016, 8, 5), "hot", [0, .046, .006], [0, 0, 0], [1.2, .7, 1.2]); },
    p => p.at([0, 0, 0], [0, 0, .5], 1, q => { q.add(pill(.015, .06, 8), "cream", [0, 0, 0], [0, 0, HALF]); q.pair((r, s) => { r.add(ball(.02, 9, 6), "cream", [s * .042, .013, 0]); r.add(ball(.02, 9, 6), "cream", [s * .042, -.013, 0]); }); }),
  ] },
  "sweet-tooth": { core: "blush", pieces: [
    ...each(["aqua", "yellow", "purple"], (p, c) => p.add(ball(.046, 14, 10), c)),
    ...each(["hot", "lime", "sky"], (p, c) => { p.add(ball(.036, 12, 8), c); p.pair((q, s) => q.add(lathe([[0, 0], [.008, 0], [.03, .032], [0, .026]], .002, 8), c, [s * .028, 0, 0], [0, 0, -s * HALF])); p.add(ring(.036, .005, 14, 5), "white", [0, 0, 0], [0, .9, 0]); }),
    ...each(["pink", "choc"], (p, c) => { p.add(ring(.033, .021, 18, 8), "tan"); p.add(ring(.033, .0215, 18, 8), c, [0, 0, .006], [0, 0, 0], [1, 1, .9]); around(7, (a, i) => p.add(pill(.0035, .01, 4), ["aqua", "yellow", "white"][i % 3], [Math.cos(a) * .034, Math.sin(a) * .034, .025], [0, 0, i * 2])); }),
    ...each(["mint", "lilac"], (p, c) => { p.add(dome(.046, 14, 5), c, [0, .008, 0], [0, 0, 0], [1, .7, 1]); p.add(dome(.046, 14, 5, false), c, [0, -.008, 0], [0, 0, 0], [1, .7, 1]); p.add(drum(.043, .043, .018, .006, 14), "cream", [0, -.009, 0]); }),
    p => { p.add(drum(.05, .05, .026, .01, 18), "white", [0, 0, -.013], [HALF, 0, 0]); around(5, a => p.add(slab([[0, 0], [.044, -.006], [.038, .02]], .006, .001), "red", [0, 0, .012], [0, 0, a])); },
  ] },
  "splash-pack": { core: "white", pieces: [
    ...each(["blue", "hot", "choc"], (p, c) => { p.add(box(.074, .078, .066, .007), "cream", [0, -.018, 0]); p.add(box(.077, .02, .069, .005, 1), c, [0, -.048, 0]); p.add(slab([[-.033, 0], [.033, 0], [.007, .03], [-.007, .03]], .076, .004), c, [0, .018, 0], [0, HALF, 0]); p.add(box(.076, .012, .014, .004, 1), "cream", [0, .05, 0]); p.add(letters("MILK", .017, .26, .005), c, [0, -.012, .034]); }),
    p => { p.add(lathe([[0, -.055], [.034, -.055], [.034, .004], [.017, .028], [.017, .04], [0, .04]], .009, 14), "white"); p.add(drum(.02, .019, .014, .004, 12), "blue", [0, .038, 0]); },
    cookie, berry, cookie,
    ...each(["white", "white"], (p, c) => { p.add(ball(.05, 14, 9), c, [0, 0, 0], [0, 0, 0], [1.1, .85, 1]); p.add(ball(.026, 9, 7), c, [.035, .028, .02]); }),
    p => { p.add(slab([[-.052, -.034], [.052, -.034], [.052, .034], [-.052, .008]], .06, .006), "yellow"); for (const [x, y, r] of [[-.02, -.014, .01], [.024, .006, .013], [.012, -.02, .006]]) p.add(ball(r, 8, 5), "orange", [x, y, .028], [0, 0, 0], [1, 1, .3]); },
    p => { p.add(ball(.05, 14, 10), "white"); for (const [x, y, r] of [[-.02, .018, .021], [.024, -.012, .017], [.02, .034, .01]]) p.add(ball(r, 9, 6), "ink", [x, y, .042 - r * .35], [-y * 14, x * 14, 0], [1.1, .9, .45]); },
  ] },
  "rocket-fuel": { core: "slate", pieces: [
    ...each(["grey", "silver", "grey"], (p, c) => boulder(p, c, "slate")),
    ...each(["orange", "purple", "aqua"], (p, c) => { p.add(ball(.038, 14, 9), c); p.add(ring(.053, .006, 20, 5), c === "aqua" ? "hot" : "butter", [0, 0, 0], [1.25, .35, 0], [1, 1, .6]); }),
    starPiece("yellow"),
    p => { can(p, "red", "white"); p.add(ball(.011, 8, 6), "yellow", [0, .002, .036], [0, 0, 0], [.8, 1.3, .4]); },
    p => { p.add(drum(.03, .03, .026, .004, 14), "silver", [0, 0, -.013], [HALF, 0, 0]); around(8, a => p.add(box(.022, .018, .024, .004, 1), "silver", [Math.cos(a) * .038, Math.sin(a) * .038, 0], [0, 0, a])); p.add(drum(.013, .013, .006, .001, 10), "ink", [0, 0, .01], [HALF, 0, 0]); },
    ...each(["white", "white"], (p, c) => { p.add(ball(.046, 12, 8), c); p.add(ball(.032, 10, 7), c, [.034, -.012, .012]); p.add(ball(.03, 10, 7), "lilac", [-.032, -.016, .008]); }),
    p => { p.add(lathe([[0, -.03], [.02, -.03], [.029, 0], [.02, .036], [0, .056]], .008, 12), "cream"); p.add(lathe([[.0215, .03], [.0235, .032], [0, .058]], .001, 12), "hot"); around(3, a => p.add(box(.007, .034, .028, .003, 1), "hot", [Math.sin(a) * .027, -.028, Math.cos(a) * .027], [0, a, 0])); p.add(ball(.0095, 9, 6), "aqua", [0, .008, .0265], [0, 0, 0], [1, 1, .5]); },
  ] },
  "rave-crew": { core: "ink", pieces: [
    ...each(["glowPink", "glowBlue"], (p, c) => { p.add(box(.088, .108, .06, .009), "purple"); for (const [y, r] of [[-.019, .029], [.031, .017]]) { p.add(ring(r, .0055, 16, 5), c, [0, y, .031]); p.add(ball(r * .8, 10, 6), "ink", [0, y, .029], [0, 0, 0], [1, 1, .3]); p.add(ball(r * .3, 7, 5), c, [0, y, .037], [0, 0, 0], [1, 1, .5]); } }),
    ...each(["glowYellow", "glowGreen", "glowOrange"], (p, c) => { p.add(drum(.053, .053, .01, .003, 20), "navy", [0, 0, -.005], [HALF, 0, 0]); p.add(ring(.038, .0016, 18, 4), "grey", [0, 0, .005]); p.add(drum(.02, .02, .006, .001, 14), c, [0, 0, .002], [HALF, 0, 0]); p.add(ball(.0045, 6, 4), "ink", [0, 0, .008]); }),
    p => { p.add(ball(.05, 14, 10), "silver"); for (let i = 0; i < 26; i++) { const y = 1 - (i + .5) / 13, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4; p.add(box(.017, .017, .005, .001, 1), ["glowBlue", "glowPink", "white", "glowPurple"][i % 4], [Math.sin(a) * r * .05, y * .05, Math.cos(a) * r * .05], [-Math.asin(y), a, 0]); } },
    ...each(["neonPink", "neonGreen", "neonBlue"], (p, c) => { p.add(box(.112, .072, .026, .007), c); p.add(box(.078, .034, .006, .002, 1), "ink", [0, .006, .012]); p.pair((q, s) => q.add(ring(.009, .004, 10, 5), "white", [s * .021, .006, .016])); }),
    p => [["glowPink", .5], ["glowBlue", -.4], ["glowGreen", .05]].forEach(([c, a], i) => p.add(pill(.0115, .09, 7), c, [(i - 1) * .02, 0, i * .012], [0, 0, a])),
  ] },
  "triple-scoop": { core: "brown", pieces: [
    p => { around(7, a => p.add(ball(.03, 9, 7), "orange", [Math.sin(a) * .026, -.004, Math.cos(a) * .026], [0, a, 0], [.75, 1.3, .9])); p.add(drum(.009, .006, .024, .002, 7), "forest", [0, .03, 0], [0, 0, .2]); },
    p => { p.add(box(.112, .07, .07, .01), "butter"); p.pair((q, s) => q.add(box(.011, .074, .074, .003, 1), "clay", [s * .028, 0, 0])); for (const [x, y] of [[-.046, .012], [-.006, -.016], [.008, .018], [.044, -.008]]) p.add(box(.014, .004, .004, .001, 1), "tan", [x, y, .036], [0, 0, x * 6]); },
    p => p.at([0, 0, 0], [0, 0, .5], 1, q => { q.add(pill(.021, .06, 10), "yellow"); for (let i = 0; i < 12; i++) q.add(ball(.0075, 5, 4), "butter", [(i % 3 - 1) * .013, (i / 3 | 0) * .017 - .018, .0185 - (i % 3 !== 1) * .004]); q.pair((r, s) => r.add(ball(.026, 8, 6), "green", [s * .017, -.03, 0], [0, 0, -s * .3], [.55, 1.5, 1])); }),
    p => p.at([0, 0, 0], [0, 0, -.6], 1, q => { q.add(lathe([[0, -.06], [.008, -.052], [.027, .024], [0, .03]], .01, 11), "orange"); for (const a of [-.4, 0, .4]) q.add(pill(.007, .03, 5), "green", [Math.sin(a) * -.02, .044, 0], [0, 0, a]); }),
    p => { p.add(ball(.044, 12, 9), "lime"); around(6, a => p.add(ball(.034, 9, 6), "green", [Math.sin(a) * .026, -.01, Math.cos(a) * .026], [-.3, a, 0], [.95, 1.05, .5])); },
    p => { p.add(ball(.045, 13, 9), "red", [0, 0, 0], [0, 0, 0], [1.05, .95, 1.05]); p.add(pill(.0045, .018, 5), "brown", [0, .047, 0]); p.add(ball(.014, 7, 5), "green", [.016, .05, 0], [0, 0, .4], [1.3, .4, .7]); },
    ...each(["brown", "brown"], (p, c) => { p.add(ball(.052, 10, 7), c, [0, 0, 0], [.4, .3, 0], [1.08, .85, 1]); p.add(lathe([[0, 0], [.009, 0], [0, .04]], 0, 5), "lime", [.012, .034, .012], [0, 0, -.2]); p.add(lathe([[0, 0], [.009, 0], [0, .034]], 0, 5), "green", [-.008, .036, .01], [0, 0, .3]); }),
    p => { p.add(ball(.046, 13, 9), "mint", [0, 0, 0], [0, 0, .2], [.88, 1.15, .88]); for (const [x, y, r] of [[-.014, .02, .009], [.016, 0, .011], [-.01, -.022, .007]]) p.add(ball(r, 7, 5), "glowGreen", [x, y, .037], [0, x * 12, 0], [1, 1, .4]); },
  ] },
  "claw-machine": { core: "purple", pieces: [
    ...each(["hot", "aqua", "yellow", "lime", "orange"], (p, c) => p.at([0, 0, 0], [.35, 0, .3], 1, q => { q.add(dome(.051, 14, 5), "white"); q.add(dome(.051, 14, 5, false), c); q.add(ring(.051, .0055, 16, 5), c, [0, 0, 0], [HALF, 0, 0]); })),
    ...[["pink", "blush"], ["sky", "white"], ["lilac", "blush"]].map(([c, inner]) => p => { p.add(ball(.044, 14, 10), c, [0, -.006, 0], [0, 0, 0], [1.1, .95, .95]); p.pair((q, s) => { q.add(ball(.018, 9, 7), c, [s * .03, .034, 0]); q.add(ball(.01, 7, 5), inner, [s * .03, .036, .012]); }); p.face([0, .002, .039], .85, { gap: .017, bend: .3 }); }),
    starPiece("yellow"),
    p => p.add(slab(heart(.046), .036, .01, 6), "hot"),
  ] },
  jackpot: { core: "orange", pieces: [
    coin, coin,
    p => { for (let i = 0; i < 6; i++) p.add(drum(.045, .045, .0165, .003, 16), i % 2 ? "yellow" : "gold", [Math.sin(i * 2) * .006, i * .0165 - .05, Math.cos(i * 2) * .006]); },
    ...each(["red", "blue", "purple"], (p, c) => { p.add(drum(.05, .05, .018, .004, 18), c, [0, 0, -.009], [HALF, 0, 0]); around(6, a => p.add(box(.016, .013, .02, .002, 1), "white", [Math.cos(a) * .043, Math.sin(a) * .043, 0], [0, 0, a])); p.add(drum(.026, .026, .006, .002, 14), "white", [0, 0, .006], [HALF, 0, 0]); }),
    p => { p.add(box(.08, .08, .08, .014), "white"); for (const [x, y] of [[-.02, .02], [.02, -.02], [0, 0], [-.02, -.02], [.02, .02]]) p.add(ball(.008, 8, 5), "red", [x, y, .039], [0, 0, 0], [1, 1, .35]); },
    p => p.add(slab([[-.058, -.024], [.058, -.024], [.046, .024], [-.046, .024]], .056, .007), "gold"),
    ...each(["hot", "green", "aqua"], gem),
    p => { p.pair((q, s) => { q.add(ball(.028, 11, 8), "red", [s * .025, -.02, 0]); q.add(tube([[s * .023, .004, 0], [s * .012, .034, 0], [.004, .05, 0]], .0042, 5, 5), "forest"); }); p.add(ball(.016, 7, 5), "green", [.02, .05, 0], [0, 0, .3], [1.3, .5, .6]); },
  ] },
};

// ---------------------------------------------------------------- stacking

/**
 * Lift a bed onto a pile that reaches the basket floor.
 * @param {string} id Basket
 * @param {Prop} bed Its scene floor, with feet at y = 0
 * @param {number} lift How far the bed's feet sit above the basket floor
 * @param {number} top The bed's surface, above its feet
 * @returns {Prop} The whole filling, with y = 0 on the basket floor
 */
export function fillBasket(id, bed, lift, top) {
  const { core, pieces } = PIECES[id], out = new Prop(), surface = lift + top;
  // The bed's own block is a shelf behind the pieces. A dark core closes the gaps below it.
  const [X, Z] = wall(0);
  out.add(box((X - .06) * 2, surface - .03, (Z - .06) * 2, .02), core, [0, (surface - .03) / 2, 0]);
  for (const { geo, paint } of bed.parts) out.parts.push({ geo: geo.clone().translate(0, lift, 0), paint });

  let seed = [...id].reduce((n, c) => n * 31 + c.charCodeAt(0) & 0xffffff, 7);
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let deck = [];
  const next = () => {
    if (!deck.length) deck = pieces.map(draw => [dice(), draw]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
    return deck.pop();
  };
  const R = .05, rows = Math.round((surface - .02 - R) / .078), step = (surface - .02 - R) / rows;
  for (let row = 0; row <= rows; row++) {
    const y = R + row * step, [hx, hz] = wall(y).map(n => n - R * .92), around = 4 * (hx + hz);
    const count = Math.floor(around / .098);
    for (let i = 0; i < count; i++) {
      let s = (i + (row % 2) / 2 + (dice() - .5) * .15) / count * around;
      let x, z, yaw;
      if (s < 2 * hx) [x, z, yaw] = [s - hx, hz, 0];
      else if ((s -= 2 * hx) < 2 * hz) [x, z, yaw] = [hx, hz - s, HALF];
      else if ((s -= 2 * hz) < 2 * hx) [x, z, yaw] = [hx - s, -hz, PI];
      else [x, z, yaw] = [-hx, s - 2 * hx - hz, -HALF];
      const sag = row ? (dice() - .5) * .022 : 0;
      out.at([x, y + sag, z], [(dice() - .5) * .5, yaw + (dice() - .5) * .7, (dice() - .5) * (row ? 1.1 : .5)], .98 + dice() * .14, next());
    }
  }
  // Nobody looks up at the scene, or out from inside the pile.
  out.hidden = (at, normal) => {
    if (at.y > surface) return normal.y < -.25;
    const side = Math.abs(at.x) - X > Math.abs(at.z) - Z ? Math.sign(at.x) * normal.x : Math.sign(at.z) * normal.z;
    return normal.y < -.8 || at.y < surface - .05 && normal.y < .8 && side < -.2;
  };
  return out;
}
