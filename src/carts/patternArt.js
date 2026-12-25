/**
 * patternArt.js — Drawings in the style that Orbit and Cubes set. Those two live in cartPatterns.js.
 *
 * House style: a deep shade of the player's paint, one bold subject in the paint
 * itself, a pale rim that catches the foil, and four-point glints. Every drawing uses
 * three inks, so it follows any paint color. Art is upright here. Each motif is
 * drawn across the tile edges, so the 128-unit tile repeats without a seam.
 */

const SIZE = 128;

/** @type {Map<string, Path2D>} */
const paths = new Map();
/** @param {string} d */
function path(d) {
  let p = paths.get(d);
  if (!p) paths.set(d, p = new Path2D(d));
  return p;
}

const GLINT = "M0 -1Q.12 -.1 .85 0Q.12 .1 0 1Q-.12 .1 -.85 0Q-.12 -.1 0 -1Z";

/**
 * @typedef {object} Pen
 * @property {CanvasRenderingContext2D} ctx
 * @property {(neon: number, deep: number, rim: number) => string} ink Weights add up to 1.
 * @property {(d: string, color: string | CanvasGradient) => void} fill
 * @property {(d: string, color: string | CanvasGradient, width: number) => void} line
 * @property {(x: number, y: number, r: number, color?: string) => void} glint
 * @property {(x: number, y: number, r: number, color: string | CanvasGradient) => void} dot
 * @property {(x: number, y: number, draw: () => void, scale?: number, turn?: number) => void} at Draws a motif and its wrapped copies.
 * @property {(x0: number, y0: number, x1: number, y1: number, ...stops: Array<[number, string]>) => CanvasGradient} ramp
 */

/** @type {Record<string, (pen: Pen) => void>} */
const ART = {
  // Free. Flat print, no foil.
  stripes({ ctx, ink }) {
    for (let x = -SIZE; x < SIZE; x += 64) {
      ctx.save();
      ctx.transform(1, 0, -1, 1, x + SIZE, 0);
      for (const [from, width, color] of [
        [0, 30, ink(1, 0, 0)], [0, 4, ink(.62, .38, 0)], [36, 3.5, ink(0, 0, 1)], [46, 8, ink(.6, .4, 0)],
      ]) {
        ctx.fillStyle = /** @type {string} */ (color);
        ctx.fillRect(/** @type {number} */ (from), 0, /** @type {number} */ (width), SIZE);
      }
      ctx.restore();
    }
  },

  checker({ ctx, ink, ramp }) {
    const edge = (x, y) => y + 9 * Math.sin(x * Math.PI / 64);
    for (let row = -1; row <= 4; row++) {
      for (let col = 0; col < 4; col++) {
        if ((row + col) % 2) continue;
        const x = col * 32, y = row * 32;
        ctx.beginPath();
        for (let i = 0; i <= 32; i += 2) ctx.lineTo(x + i, edge(x + i, y));
        for (let i = 32; i >= 0; i -= 2) ctx.lineTo(x + i, edge(x + i, y + 32));
        ctx.closePath();
        // The cloth turns away from the light once per wave.
        const lit = [.62, 1, .8, .5, .62];
        ctx.fillStyle = ramp(x, 0, x + 32, 0, [0, ink(lit[col], 1 - lit[col], 0)], [1, ink(lit[col + 1], 1 - lit[col + 1], 0)]);
        ctx.fill();
        ctx.strokeStyle = ink(0, 0, 1);
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
  },

  // Common. Pale rims carry a still foil.
  dots({ ink, line, fill, dot, glint, at, ramp }) {
    const neon = ink(1, 0, 0), rim = ink(0, 0, 1), dim = ink(.42, .58, 0);
    at(0, 0, () => {
      // Buses leave one side of the tile and enter the other.
      const traces = "M46 52H30L18 40H0 M46 60H24L14 50H0 M46 68H22L14 76H0 M46 76H30L16 90H0" +
        "M82 52H98L110 40H128 M82 60H104L114 50H128 M82 68H106L114 76H128 M82 76H98L112 90H128" +
        "M52 46V30L40 18V0 M60 46V24L50 14V0 M68 46V22L76 14V0 M76 46V30L90 16V0" +
        "M52 82V98L40 110V128 M60 82V104L50 114V128 M68 82V106L76 114V128 M76 82V98L90 112V128";
      line(traces, neon, 3.4);
      line("M24 0V12L12 24H0 M104 0V12L116 24H128 M24 128V116L12 104H0 M104 128V116L116 104H128", dim, 3.4);
      for (const [x, y] of [[18, 40], [110, 40], [16, 90], [112, 90], [40, 18], [90, 16], [40, 110], [90, 112]]) {
        dot(x, y, 5.4, rim);
        dot(x, y, 2.5, ink(0, 1, 0));
      }
      fill("M42 48L48 42H80L86 48V80L80 86H48L42 80Z", rim);
      fill("M45 49.5L49.5 45H78.5L83 49.5V78.5L78.5 83H49.5L45 78.5Z", ramp(45, 45, 83, 83, [0, ink(.5, .5, 0)], [1, ink(.05, .95, 0)]));
      fill("M54 54H74V74H54Z", neon);
      fill("M54 54H74L54 74Z", ink(.45, 0, .55));
      glint(74, 54, 11);
    });
    glint(0, 64, 5);
    glint(128, 64, 5);
  },

  waves({ ctx, ink, fill, line, dot, glint, ramp }) {
    const rim = ink(0, 0, 1);
    const crest = "M-6 52C10 50 14 6 42 6C58 6 66 20 60 31C57 24 50 21 45 25C40 30 44 39 54 42C62 45 68 50 76 52";
    // Each row covers the foot of the row above, past both ends of the tile.
    for (let row = -3; row < 5; row++) {
      for (let col = -2; col < 3; col++) {
        ctx.save();
        ctx.translate(col * 64 + (row & 1) * 32, row * 32);
        fill(crest + "V84H-6Z", ramp(0, 6, 0, 62, [0, ink(1, 0, 0)], [.45, ink(.8, .2, 0)], [1, ink(0, 1, 0)]));
        line("M5 51C19 44 21 16 41 13.5 M15 53C27 46 27 26 37 21", ink(.35, .65, 0), 2);
        line(crest, rim, 2.8);
        dot(63, 12, 2.2, rim);
        dot(68, 20, 1.4, rim);
        dot(57, 3, 1.3, rim);
        if (!((row + col) & 1)) glint(27, 13, 6.5);
        ctx.restore();
      }
    }
  },

  // Rare. A white light sweeps across the pale ink.
  diamond({ ink, fill, line, dot, glint, at }) {
    const rim = ink(0, 0, 1);
    const gem = () => {
      line("M-13 -15H13L25 -3L0 27L-25 -3Z", ink(0, 1, 0), 7);
      fill("M-13 -15H13L25 -3L0 27L-25 -3Z", ink(1, 0, 0));
      fill("M-13 -15L-25 -3H-11Z M13 -15L11 -3H25Z", ink(.55, 0, .45));
      fill("M-13 -15L-11 -3L0 -15Z M0 -15L11 -3L13 -15Z", ink(.25, 0, .75));
      fill("M0 -15L-11 -3H11Z", ink(.8, 0, .2));
      fill("M-25 -3H-11L0 27Z", ink(.62, .38, 0));
      fill("M11 -3H25L0 27Z", ink(.34, .66, 0));
      fill("M-11 -3H0V27Z", ink(.45, 0, .55));
      line("M-25 -3H25 M-11 -3L0 27L11 -3 M-13 -15L-11 -3L0 -15L11 -3L13 -15", rim, .9);
      line("M-13 -15H13L25 -3L0 27L-25 -3Z", rim, 2.4);
      glint(-13, -13, 12);
    };
    // Four stones per tile, close enough that a cart panel always holds a few.
    for (const [x, y, scale, turn] of [[32, 30, 1.12, -.2], [96, 94, 1.12, .2], [97, 28, .88, .26], [32, 93, .88, -.26]]) {
      at(x, y, gem, scale, turn);
    }
    for (const [x, y, r] of [[65, 60, 11], [1, 62, 10], [65, 125, 10], [2, 126, 8]]) at(x, y, () => glint(0, 0, r));
    for (const [x, y, r] of [[78, 48, 1.8], [8, 108, 1.8], [54, 76, 1.8], [122, 6, 1.6], [56, 112, 1.6], [10, 4, 1.6]]) {
      at(x, y, () => dot(0, 0, r, ink(.5, 0, .5)));
    }
  },

  // Epic. The rim runs through the whole rainbow.
  chevron({ ctx, ink, fill, line, glint, at, ramp }) {
    const rim = ink(0, 0, 1);
    // One lick of fire. The tip curls over, and the root fades into the ground.
    const flame = "M-17 40C-25 20 -19 4 -9 -9C-2 -19 3 -30 -4 -46C12 -38 19 -24 14 -9C19 -11 22 -16 22 -23C32 -8 30 12 22 24C18 30 17 35 17 40C12 54 -11 54 -17 40Z";
    const core = "M-9 40C-15 24 -7 14 0 4C5 -4 7 -12 6 -22C13 -12 13 -2 9 7C13 6 15 3 17 -1C20 12 15 21 11 28C9 32 9 36 8 40C5 46 -6 46 -9 40Z";
    const lick = () => {
      line(flame, ink(0, 1, 0), 6);
      fill(flame, ramp(0, -46, 0, 50, [0, ink(1, 0, 0)], [.6, ink(.9, .1, 0)], [1, ink(.15, .85, 0)]));
      line(flame, rim, 2.4);
      fill(core, ramp(0, -22, 0, 46, [0, ink(.25, 0, .75)], [.5, ink(.62, 0, .38)], [1, ink(1, 0, 0)]));
    };
    for (let row = -2; row < 5; row++) {
      for (let col = -2; col < 4; col++) {
        ctx.save();
        ctx.translate(col * 64 + (row & 1) * 32 + 16, row * 32 + 16);
        // Neighbors lean apart, so the fire never lines up in columns.
        if (col & 1) ctx.scale(-1, 1);
        ctx.scale(.86, .86);
        lick();
        ctx.restore();
      }
    }
    for (const [x, y, r] of [[8, 4, 8], [104, 68, 8], [70, 34, 5]]) at(x, y, () => glint(0, 0, r));
  },

  starburst({ ink, fill, line, dot, glint, at }) {
    const rim = ink(0, 0, 1);
    const heart = "M0 29C-9 19 -30 8 -30 -9C-30 -21 -21 -27 -13 -27C-7 -27 -2 -24 0 -18C2 -24 7 -27 13 -27C21 -27 30 -21 30 -9C30 8 9 19 0 29Z";
    const jewel = () => {
      line(heart, ink(0, 1, 0), 8);
      fill(heart, rim);
      fill("M0 24C-8 16 -26 6 -26 -9C-26 -19 -19 -23 -13 -23C-6 -23 -2 -19 0 -11C2 -19 6 -23 13 -23C19 -23 26 -19 26 -9C26 6 8 16 0 24Z", ink(.72, .28, 0));
      // Cut facets around a flat heart-shaped table.
      fill("M0 -11C-2 -19 -6 -23 -13 -23L-11 -14L0 -4Z M-13 -23C-19 -23 -26 -19 -26 -9L-16 -7L-11 -14Z", ink(.45, 0, .55));
      fill("M0 -11C2 -19 6 -23 13 -23L11 -14L0 -4Z", ink(.8, 0, .2));
      fill("M13 -23C19 -23 26 -19 26 -9L16 -7L11 -14Z", ink(1, 0, 0));
      fill("M-26 -9C-26 4 -12 13 -7 18L-6 7L-16 -7Z", ink(.86, .14, 0));
      fill("M26 -9C26 4 12 13 7 18L6 7L16 -7Z", ink(.4, .6, 0));
      fill("M0 -4L-11 -14L-16 -7L-6 7L0 13L6 7L16 -7L11 -14Z", ink(1, 0, 0));
      fill("M0 -4L-11 -14L-16 -7L-6 7Z", ink(.6, 0, .4));
      line("M0 -4L-11 -14L-16 -7L-6 7L0 13L6 7L16 -7L11 -14ZM0 13V24", rim, 1);
      glint(-18, -17, 11);
    };
    for (const [x, y, scale, turn] of [[32, 32, 1.06, -.18], [96, 96, 1.06, .18], [97, 31, .84, .24], [32, 95, .84, -.24]]) at(x, y, jewel, scale, turn);
    for (const [x, y, r] of [[65, 62, 11], [1, 63, 10], [65, 126, 10], [1, 126, 8]]) at(x, y, () => glint(0, 0, r));
    for (const [x, y, r] of [[70, 44, 1.8], [8, 8, 1.8], [56, 78, 1.8], [60, 112, 1.5], [122, 6, 1.5], [4, 112, 1.5]]) at(x, y, () => dot(0, 0, r, ink(.7, 0, .3)));
  },

  barcode({ ctx, ink, fill, line, dot, glint, at, ramp }) {
    const rim = ink(0, 0, 1);
    const apple = "M0 -13C-6 -20 -27 -20 -27 2C-27 20 -14 31 -6 29C-3 28 3 28 6 29C14 31 27 20 27 2C27 -20 6 -20 0 -13Z";
    const relic = () => {
      // Sunburst and halo behind the fruit.
      for (let i = 0; i < 24; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 12);
        fill(i % 2 ? "M-2.4 -34L0 -44L2.4 -34Z" : "M-4 -34L0 -56L4 -34Z", i % 2 ? rim : ink(1, 0, 0));
        ctx.restore();
      }
      dot(0, 0, 38, rim);
      dot(0, 0, 35.4, ink(0, 1, 0));
      dot(0, 0, 33.5, ink(.55, .45, 0));
      dot(0, 0, 31.5, ink(.12, .88, 0));
      ctx.translate(0, -1);
      line(apple, ink(0, 1, 0), 4);
      fill(apple, ramp(-20, -18, 20, 28, [0, ink(.8, 0, .2)], [.4, ink(1, 0, 0)], [1, ink(.35, .65, 0)]));
      line(apple, rim, 1.8);
      line("M-19 -4C-19 -10 -15 -12 -11 -11", rim, 3.4);
      line("M0 -11C0 -19 3 -24 8 -27", ink(.2, .8, 0), 4.6);
      line("M0 -11C0 -19 3 -24 8 -27", rim, 2);
      fill("M2 -17C6 -29 18 -29 25 -26C22 -16 12 -12 2 -17Z", ink(1, 0, 0));
      line("M2 -17C6 -29 18 -29 25 -26C22 -16 12 -12 2 -17ZM5 -18L20 -24", rim, 1.3);
      glint(-15, -13, 13);
    };
    for (const [x, y] of [[32, 32], [96, 96]]) at(x, y, relic, .84);
    for (const [x, y] of [[96, 32], [32, 96]]) at(x, y, () => {
      glint(0, 0, 22, ink(1, 0, 0));
      glint(0, 0, 14);
      for (const [dx, dy] of [[11, 11], [-11, 11], [11, -11], [-11, -11]]) dot(dx, dy, 2.1, rim);
    });
  },

  // Legendary. Rainbow rims and a white flash together, on the busiest drawing.
  bolt({ ink, fill, line, dot, glint, at }) {
    const rim = ink(0, 0, 1);
    // A dim cloud bank gives the strike some depth.
    const puff = "M-34 11C-44 11 -45 -3 -35 -5C-36 -17 -20 -21 -14 -13C-9 -25 11 -24 13 -11C22 -17 34 -10 31 -2C43 -2 43 11 33 11Z";
    for (const [x, y, scale] of [[20, 26, .9], [104, 92, 1], [98, 14, .6], [16, 104, .6]]) {
      at(x, y, () => {
        fill(puff, ink(.16, .84, 0));
        line("M-35 -5C-36 -17 -20 -21 -14 -13C-9 -25 11 -24 13 -11C22 -17 34 -10 31 -2", ink(.42, .58, 0), 1.6);
      }, scale);
    }
    // One strike crosses every vertical tile edge. Forks leave it, and fine leaders leave the forks.
    const strike = "M58 0L60 7L55 12L58 18L42 28L47 29L39 36L42 43L31 49L44 46L51 49L58 46L53 57" +
      "L68 66L67 70L78 77L72 81L83 87L71 89L60 98L62 104L52 113L55 119L58 128";
    const forks = "M58 18L74 25L79 32L88 33L85 38L104 51L101 58L117 68 M39 36L27 35L24 40L15 41L10 51" +
      " M53 57L46 64L35 66L38 69L22 79L26 83L17 96 M78 77L86 71L97 73L116 60" +
      " M60 98L47 102L36 99L25 106L27 108L12 120 M71 89L87 97L90 103L106 110";
    const leaders = "M79 32L87 22L94 21L108 12 M104 51L110 48L116 52L125 48 M24 40L22 27L10 19" +
      " M97 73L109 83L120 84L124 89 M26 83L30 86L29 94L36 99 M35 66L25 64L19 70L7 71" +
      " M90 103L86 112L92 113L90 122 M47 102L38 112L32 114L29 124";
    // The glow builds up from the ground color to the paint. Only the hot core carries the rainbow.
    for (const [width, color] of /** @type {Array<[number, string]>} */ ([
      [19, ink(.2, .8, 0)], [13, ink(.42, .58, 0)], [8.5, ink(.75, .25, 0)], [6, ink(1, 0, 0)], [3.2, rim],
    ])) {
      at(0, 0, () => {
        line(leaders, color, width * .36);
        line(forks, color, width * .62);
        line(strike, color, width);
      });
    }
    for (const [x, y, r] of [[58, 46, 11], [83, 87, 9], [117, 68, 6], [10, 51, 6], [12, 120, 5]]) at(x, y, () => glint(0, 0, r));
    for (const [x, y] of [[112, 32], [6, 86], [70, 116], [66, 38]]) at(x, y, () => dot(0, 0, 1.5, rim));
  },
};

/**
 * Draws one tile.
 * @param {CanvasRenderingContext2D} ctx Scaled to 128 units.
 * @param {string} id
 * @param {boolean} rimIsGreen The rainbow foil reads its rim from green. The other finishes use blue.
 * @returns {boolean} False when this file has no drawing for the id.
 */
export function drawPatternArt(ctx, id, rimIsGreen) {
  const art = ART[id];
  if (!art) return false;
  const byte = n => Math.round(n * 255);
  const ink = (neon, deep, rim) => `rgb(${byte(neon)},${byte(rimIsGreen ? rim : deep)},${byte(rimIsGreen ? deep : rim)})`;
  const rimInk = ink(0, 0, 1);
  /** @type {Pen} */
  const pen = {
    ctx,
    ink,
    fill(d, color) {
      ctx.fillStyle = color;
      ctx.fill(path(d));
    },
    line(d, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(path(d));
    },
    dot(x, y, r, color) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    },
    glint(x, y, r, color = rimInk) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(r, r);
      ctx.fillStyle = color;
      ctx.fill(path(GLINT));
      ctx.restore();
    },
    at(x, y, draw, scale = 1, turn = 0) {
      for (const dy of [-SIZE, 0, SIZE]) {
        for (const dx of [-SIZE, 0, SIZE]) {
          ctx.save();
          ctx.translate(x + dx, y + dy);
          ctx.rotate(turn);
          ctx.scale(scale, scale);
          draw();
          ctx.restore();
        }
      }
    },
    ramp(x0, y0, x1, y1, ...stops) {
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const [stop, color] of stops) gradient.addColorStop(stop, color);
      return gradient;
    },
  };
  ctx.save();
  // The basket's second UV runs right to left and bottom to top.
  ctx.translate(SIZE, SIZE);
  ctx.rotate(Math.PI);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = ink(0, 1, 0);
  ctx.fillRect(0, 0, SIZE, SIZE);
  art(pen);
  ctx.restore();
  return true;
}
