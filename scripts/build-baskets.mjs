/**
 * build-baskets.mjs — Builds every basket from the toy kit in scripts/baskets/.
 *
 *   npm run build:baskets              # all of them
 *   npm run build:baskets -- jackpot   # one
 *
 * Writes public/models/baskets/<id>.glb and <id>.json, plus the six Groceries models.
 * Rarity sets how alive a basket is:
 *   Free: still. Common: the toys jiggle. Rare: the star of the basket acts.
 *   Epic: lights and one moving showpiece. Legendary: a working machine.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { breakUp, Prop, writeGlb } from "./baskets/kit.mjs";
import { buildBaguette } from "./baskets/baguette.mjs";
import { fillBasket } from "./baskets/piles.mjs";
import { aliens, breakfast, claw, cleanUp, desert, groceries, jackpot, milk, nightShift, rave, space, sweets } from "./baskets/props.mjs";

const PI = Math.PI, TAU = PI * 2;
const OUT = new URL("../public/models/baskets/", import.meta.url);
/** Middle of the cart's basket in model space. Front is +X, the handle is -X, the rim is at 0.93. */
const CX = .055, FLOOR = .412;
/** The bottom of the basket. */
const BOTTOM = .393;
/** Yaw that turns a prop's face to the front, the handle or a side. */
const FRONT = PI / 2;

const sin = (t, turns = 1, phase = 0) => Math.sin(TAU * (t * turns + phase));
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
/** 0 to 1 and back over the given window. */
const hump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));

/** Small hop and tilt, a little different for each slot. */
const jiggle = (i, loop, hop = .008, tilt = .045) => {
  const turns = Math.round(loop / 2) || 1, phase = i * .37 % 1;
  return t => ({
    at: [0, hop * sin(t, turns, phase), 0],
    turn: [tilt * sin(t, turns, phase + .2) * .6, 0, tilt * sin(t, turns, phase + .45)],
  });
};

/**
 * One slot: [name, prop, x, y, z, yaw, scale, options]. x and z are from the middle, y is above the bed.
 * `lean` tips the prop, `move` replaces the jiggle, `parts` are moving children.
 */
const slot = (name, prop, x, y, z, yaw = 0, scale = 1, options = {}) => ({ name, prop, x, y, z, yaw, scale, ...options });

function basket(id, { bed, top, loop, clip = "Idle", hop, prefix = "Slot", slots, lift = .13, chunks }) {
  const floor = FLOOR + lift;
  const nodes = slots.map((s, i) => ({
    name: prefix + i, at: [CX + s.x, floor + top + s.y, s.z], turn: [s.lean?.[0] ?? 0, FRONT + s.yaw, s.lean?.[1] ?? 0],
    move: s.move ?? jiggle(i, loop, hop),
    children: [{ name: s.name, prop: s.prop, scale: s.scale, children: s.parts }],
  }));
  const filling = fillBasket(id, bed, floor - BOTTOM, top);
  // The game draws the bed from this hidden node through layout.base.
  nodes.push({ name: "Bed", prop: filling, at: [CX, BOTTOM, 0] });
  // Hidden chunks that replace the machine in slot 0 when it spills.
  if (chunks) nodes.push({ name: "Break", children: chunks.map((prop, i) => ({ name: "Chunk" + i, prop })) });
  const { glb, triangles } = writeGlb(id, nodes, { loop, clip });
  writeFileSync(new URL(id + ".glb", OUT), glb);
  const names = slots.map((_, i) => prefix + i);
  // A lighter cart rides lower in its bed.
  const stages = [0, 4, 8, 12].map((n, level) => ({ level, items: names.slice(0, n), offsetY: [0, -.03, -.015, 0][level], showBase: level > 0 }));
  writeFileSync(new URL(id + ".json", OUT), JSON.stringify({
    name: id, stages, base: [{ mesh: "Bed", position: [CX, BOTTOM, 0], quaternion: [0, 0, 0, 1], scale: [1, 1, 1] }],
  }, null, 2) + "\n");
  console.log(id.padEnd(24), String(Math.round(glb.length / 1024)).padStart(5), "KB", String(triangles).padStart(7), "triangles");
}

const BASKETS = {
  "breakfast-of-champions": () => basket("breakfast-of-champions", {
    bed: breakfast.Bed, top: .165, loop: 2, slots: [
      slot("Egg", breakfast.Egg, .19, .03, .01, .25, 1.15),
      slot("Cereal", breakfast.Cereal, -.17, .02, -.12, .35, 1.3, { lean: [-.05, .08] }),
      slot("Toast", breakfast.Toast, .02, .04, .13, -.3, 1.25, { lean: [-.12, -.08] }),
      slot("Pancakes", breakfast.Pancakes, .0, .02, -.1, .2, 1.1),
      slot("Milk", breakfast.Milk, -.19, .02, .1, -.35, 1.05),
      slot("Juice", breakfast.Juice, .29, .01, -.14, .3, 1.15),
      slot("Croissant", breakfast.Croissant, .3, .01, .13, -.5, 1.05),
      slot("Bacon", breakfast.Bacon, -.07, .05, .015, .1, 1.15, { lean: [-.18, .12] }),
      slot("Carton", breakfast.Carton, .13, .01, -.17, 1.5, .8),
      slot("Orange", breakfast.Orange, .16, .01, .16, 0, .85),
      slot("Banana", breakfast.Banana, -.28, .03, -.01, 1.4, 1),
      slot("Jam", breakfast.Jam, -.06, .02, .19, -.2, .95),
    ],
  }),
  "night-shift": () => basket("night-shift", {
    bed: nightShift.Bed, top: .19, loop: 2, slots: [
      slot("Raccoon", nightShift.Raccoon, .11, 0, .0, .2, 1.22),
      slot("Cone", nightShift.Cone, -.16, 0, .12, .3, 1.2),
      slot("Toolbox", nightShift.Toolbox, .28, 0, .13, -.25, .92),
      slot("Barricade", nightShift.Barricade, -.2, 0, -.12, .25, 1.15),
      slot("HardHat", nightShift.HardHat, .28, 0, -.14, .5, .92),
      slot("Wrench", nightShift.Wrench, -.03, -.01, .17, -.3, 1.1, { lean: [-.1, .25] }),
      slot("WetFloor", nightShift.WetFloor, .06, 0, -.17, .35, 1),
      slot("Coffee", nightShift.Coffee, .17, 0, .19, -.4, .85),
      slot("Hammer", nightShift.Hammer, -.06, -.01, -.07, .4, 1.1, { lean: [.1, -.2] }),
      slot("Radio", nightShift.Radio, -.29, 0, .02, -.6, 1),
      slot("Flashlight", nightShift.Flashlight, -.06, -.01, .06, .3, 1, { lean: [-.15, .18] }),
      slot("MiniCone", nightShift.MiniCone, .33, 0, 0, 0, .75),
    ],
  }),
  "clean-up": () => {
    const float = (i, rise) => t => ({ at: [.012 * sin(t, 1, i * .3), rise * sin(t, 1, i * .41), .012 * sin(t, 1, i * .3 + .25)] });
    basket("clean-up", {
      bed: cleanUp.Bed, top: .185, loop: 4, slots: [
        slot("Duck", cleanUp.Duck, .08, -.01, 0, .2, 1.15),
        slot("Bucket", cleanUp.Bucket, -.19, 0, .11, -.3, 1.35),
        slot("Spray", cleanUp.Spray, -.18, 0, -.12, .4, 1.25),
        slot("Soap", cleanUp.Soap, .29, .03, .11, -.2, .95, { lean: [.45, 0] }),
        slot("Sponge", cleanUp.Sponge, .27, .0, -.14, .35, .95, { lean: [-.1, .1] }),
        slot("Duckling", cleanUp.Duckling, .11, 0, .18, -.35, 1),
        slot("BubbleBig", cleanUp.BubbleBig, -.02, .27, -.17, .2, 1, { move: float(1, .02) }),
        slot("Plunger", cleanUp.Plunger, -.05, .01, .17, 0, 1.1, { lean: [.1, .2] }),
        slot("Brush", cleanUp.Brush, .07, .02, -.18, .3, .95, { lean: [-.35, 0] }),
        slot("BubbleMid", cleanUp.BubbleMid, .22, .27, .14, 0, 1, { move: float(2, .024) }),
        slot("Roll", cleanUp.Roll, -.3, 0, -.01, .1, 1),
        slot("BubbleSmall", cleanUp.BubbleSmall, .27, .2, -.1, 0, 1, { move: float(3, .03) }),
      ],
    });
  },
  "desert-loot": () => basket("desert-loot", {
    bed: desert.Bed, top: .19, loop: 4, hop: .004, slots: [
      // The cactus dances.
      slot("Spike", desert.Spike, .09, -.02, .02, .15, 1.2, { move: t => ({ at: [.012 * sin(t, 2), .016 * Math.abs(sin(t, 2)), 0], turn: [0, .16 * sin(t, 1), .15 * sin(t, 2)] }) }),
      slot("Mesa", desert.Mesa, -.19, -.02, -.1, .3, 1.15, { move: () => ({}) }),
      slot("Skull", desert.Skull, -.13, .01, .13, -.25, 1.15),
      slot("Crystals", desert.Crystals, .25, 0, -.13, .2, 1.05),
      slot("Chest", desert.Chest, .28, 0, .12, -.3, 1),
      slot("Prickly", desert.Prickly, -.04, -.01, -.13, .4, 1.15),
      // The snake looks around.
      slot("Snake", desert.Snake, .09, 0, .18, -.2, .95, { move: t => ({ turn: [0, .4 * sin(t), 0], at: [0, .006 * sin(t, 2), 0] }) }),
      // Tumbleweed rolls back and forth.
      slot("Tumbleweed", desert.Tumbleweed, -.28, .05, .03, 0, .92, { move: t => ({ at: [0, .012 * Math.abs(sin(t, 2)), .04 * sin(t)], turn: [.8 * sin(t), 0, 0] }) }),
      slot("Barrel", desert.Barrel, .15, 0, -.18, .3, .85),
      slot("Urn", desert.Urn, -.02, 0, .19, .4, .85),
      slot("Sign", desert.Sign, -.28, -.01, .17, .1, 1.1),
      slot("Mesita", desert.Mesita, .34, -.02, 0, 0, .72, { move: () => ({}) }),
    ],
  }),
  "sweet-tooth": () => basket("sweet-tooth", {
    bed: sweets.Bed, top: .19, loop: 4, slots: [
      // The donut rocks like a wheel and hops.
      slot("Dolly", sweets.Dolly, .13, .0, .0, .15, 1.12, { move: t => ({ at: [0, .034 * Math.abs(sin(t, 1.5)) * (t < .667 ? 1 : 0), .02 * sin(t)], turn: [0, 0, -.3 * sin(t)] }) }),
      slot("Cone", sweets.Cone, -.19, -.01, .12, -.2, 1.25),
      slot("Cupcake", sweets.Cupcake, .27, 0, .13, -.3, 1.1),
      // The lollipop spins on its stick.
      slot("Lolly", sweets.Lolly, -.13, -.01, -.13, .2, 1.3, { move: t => ({ at: [0, .006 * sin(t, 2), 0], turn: [0, TAU * ease((t - .1) / .45), 0] }) }),
      slot("Coffee", sweets.Coffee, -.26, 0, -.07, .4, 1.15),
      slot("Macarons", sweets.Macarons, .28, 0, -.13, .2, .95),
      slot("ChocDonut", sweets.ChocDonut, -.02, .0, .17, -.4, .95, { lean: [-.25, 0] }),
      slot("Cake", sweets.Cake, .13, 0, -.17, .3, 1.05),
      slot("Gummy", sweets.Gummy, .15, 0, .19, -.2, .95),
      slot("Box", sweets.Box, -.05, .02, -.02, .3, .9),
      slot("Candy", sweets.Candy, .35, .01, 0, .2, .85),
      slot("Eclair", sweets.Eclair, -.31, .02, .05, 1.3, .85),
    ],
  }),
  "splash-pack": () => basket("splash-pack", {
    bed: milk.Bed, top: .19, loop: 4, slots: [
      // Moo floats in the pool, nods and looks both ways.
      slot("Moo", milk.Moo, .17, -.02, .02, .12, 1.12, {
        move: t => ({ at: [0, .011 * sin(t, 1), 0], turn: [.05 * sin(t, 1, .2), .1 * sin(t), 0] }),
        parts: [{ name: "MooHead", prop: milk.MooHead, at: [0, .165, .035], move: t => ({ turn: [.14 * sin(t, 2) + .06, .42 * (hump(t, .08, .2, .34, .46) - hump(t, .56, .68, .82, .94)), .1 * sin(t)] }) }],
      }),
      slot("WholeMilk", milk.WholeMilk, -.15, 0, -.11, .3, 1.25, { lean: [0, .06] }),
      slot("Strawberry", milk.Strawberry, -.13, 0, .12, -.25, 1.22, { lean: [0, -.07] }),
      slot("Bottle", milk.Bottle, .28, -.01, -.14, .3, 1.02),
      slot("Chocolate", milk.Chocolate, .04, 0, -.17, .2, 1, { lean: [0, -.05] }),
      slot("Cookie", milk.Cookie, .26, .06, .16, -.35, 1.05, { lean: [-.3, .2] }),
      slot("Banana", milk.Banana, .06, 0, .18, -.35, 1.02, { lean: [0, .08] }),
      slot("Shake", milk.Shake, -.27, 0, .02, -.2, 1.2),
      slot("OatMilk", milk.OatMilk, -.29, 0, -.17, .5, 1),
      slot("Sandwich", milk.Sandwich, .16, .045, -.19, .5, .9, { lean: [-.35, 0] }),
      slot("Creamer", milk.Creamer, -.28, 0, .18, -.5, 1),
      slot("Gulp", milk.Creamer, .35, -.01, .02, .4, .7),
    ],
  }),
  "rocket-fuel": () => {
    // Rumble on the pad, lift, hover, settle.
    const lift = t => .15 * hump(t, .3, .48, .72, .9);
    const burn = t => Math.max(.0, hump(t, .16, .3, .84, .94));
    basket("rocket-fuel", {
      bed: space.Bed, lift: .08, top: .2, loop: 6, slots: [
        slot("Rocket", space.Rocket, .03, .03, 0, .15, 1.12, {
          move: t => ({ at: [.004 * burn(t) * sin(t, 30), lift(t), .004 * burn(t) * sin(t, 23)], turn: [.03 * sin(t, 3) * burn(t), .5 * hump(t, .36, .5, .66, .8), .04 * sin(t, 2) * burn(t)] }),
          parts: [{ name: "FxFlame", prop: space.Flame, at: [0, .012, 0], move: t => { const f = burn(t); return { scale: [f * (.95 + .08 * sin(t, 31)), f * (.35 + 5 * lift(t)) * (1 + .16 * sin(t, 27)), f * (.95 + .08 * sin(t, 31))] }; } }],
        }),
        // The satellite orbits the rocket.
        slot("Satellite", space.Satellite, .03, .42, 0, 0, .85, { move: t => ({ at: [.2 * Math.cos(TAU * t), .035 * sin(t, 1, .1), .2 * Math.sin(TAU * t)], turn: [.2, -TAU * t, .15] }) }),
        slot("Cadet", space.Cadet, .27, 0, .11, -.15, 1.05, {
          parts: [{ name: "CadetArm", prop: space.CadetArm, at: [.045, .08, .01], turn: [0, 0, -.5], move: t => ({ turn: [0, 0, -.35 + .4 * sin(t, 6) * hump(t, .3, .36, .8, .88)] }) }, { name: "CadetArm2", prop: space.CadetArm, at: [-.045, .075, .015], turn: [.4, 0, 2.5] }],
        }),
        slot("Moon", space.Moon, .25, .07, -.13, .25, 1.05, { move: t => ({ at: [0, .012 * sin(t, 2), 0], turn: [0, .25 * sin(t), .12 * sin(t, 1, .3)] }) }),
        slot("Saturn", space.Saturn, -.2, .1, .12, -.2, 1.05, { lean: [.1, .35], move: t => ({ at: [0, .014 * sin(t, 2, .3), 0], turn: [0, .3 * sin(t), 0] }) }),
        slot("Pocket", space.Pocket, -.18, .0, -.13, .2, 1.1, { lean: [0, .12] }),
        slot("Button", space.Button, .34, .01, 0, .1, .75),
        slot("Fuel", space.Fuel, -.3, 0, -.02, -.3, 1.1),
        slot("Rover", space.Rover, .12, .01, .19, -.3, .92),
        slot("Comet", space.Comet, .09, .03, -.19, .3, 1),
        slot("Flag", space.Flag, -.28, 0, .19, .5, .95),
        slot("Booster", space.Booster, -.07, 0, .18, -.2, .9),
      ],
    });
  },
  "rave-crew": () => {
    const spots = [[.28, -.13], [.28, .13], [.13, 0], [.02, -.15], [.02, .15], [.3, 0], [.16, -.16], [.16, .16], [.02, 0], [-.08, -.08], [-.08, .08]];
    const dancer = (i, x, z, y = 0, yaw = 0, scale = 1.05) => {
      const phase = i % 2 / 2, kind = i % 3;
      return slot("Raver" + i, rave.body(i), x, y, z, yaw, scale, {
        // Two seconds is four beats at 120 BPM.
        move: t => {
          const hop = Math.abs(sin(t, 2, phase / 2));
          return { at: [0, .026 * hop, .008 * sin(t, 2, phase)], turn: [.05 * sin(t, 4), kind === 1 ? .5 * sin(t, 1, phase) : .15 * sin(t, 2, phase), .11 * sin(t, 2, phase)] };
        },
        parts: [{ name: "Arms" + i, prop: rave.arms(i), at: [0, .118, 0], move: t => ({ turn: [kind === 0 ? .3 * sin(t, 4, phase) : .16 * sin(t, 2), 0, kind === 2 ? .3 * sin(t, 2, phase) : .16 * sin(t, 2, phase)] }) }],
      });
    };
    const beam = (name, z, color, phase) => {
      const p = new Prop();
      p.add(aliens.Beam.parts[1].geo, "white");
      p.colorAt = ([, y]) => [...color, .3 * (1 + y)];
      return { name, prop: p, at: [z, .42, -.012], scale: [1, .5, 1], move: t => ({ turn: [-.55 + .22 * sin(t, 1, phase), 0, .45 * sin(t, 1, phase + .25)] }) };
    };
    basket("rave-crew", {
      bed: rave.Bed, lift: .09, top: .2, loop: 2, clip: "Dance", prefix: "Dancer", slots: [
        // The DJ works both decks under the mirror ball and the light beams.
        slot("DJ", undefined, -.31, 0, 0, 0, 1, {
          move: t => ({ at: [0, .0004 * sin(t, 1), 0] }),
          parts: [
            { name: "Raver0", prop: rave.body(0), at: [0, .025, -.025], scale: 1.12, move: t => ({ at: [0, .014 * Math.abs(sin(t, 2)), 0], turn: [.12 * sin(t, 4), .3 * sin(t), 0] }), children: [{ name: "Arms0", prop: rave.arms(0), at: [0, .118, 0], move: t => ({ turn: [.25 * sin(t, 4), 0, .25 * sin(t, 2)] }) }] },
            { name: "FxBall", prop: rave.Ball, at: [0, .39, .13], scale: .82, move: t => ({ turn: [0, TAU * t, 0] }) },
            beam("FxBeamA", -.16, [1, .2, .75], 0), beam("FxBeamB", .16, [.15, .85, 1], .5), beam("FxBeamC", -.08, [1, .85, .2], .3), beam("FxBeamD", .08, [.65, .35, 1], .8),
          ],
        }),
        ...spots.map(([x, z], i) => dancer(i + 1, x, z, 0, [.2, -.2, 0, .5, -.5, 0, 2.6, -2.4, .2, .4, -.4][i])),
      ],
    });
  },
  "triple-scoop": () => {
    // The cow rises into the beam, hangs there, then drops back into the crop circle.
    const up = t => ease((t - .1) / .42) * (1 - ease((t - .8) / .12));
    basket("triple-scoop", {
      bed: aliens.Bed, lift: .06, top: .18, loop: 6, hop: .005, slots: [
        slot("Saucer", aliens.Saucer, 0, .5, 0, .1, 1.05, {
          move: t => ({ at: [.012 * sin(t), .014 * sin(t, 2, .15), .012 * sin(t, 1, .25)], turn: [.07 * sin(t, 1, .1), TAU * t, .07 * sin(t, 1, .35)] }),
          parts: [
            { name: "Rim", prop: aliens.Rim, move: t => ({ turn: [0, TAU * t, 0] }) },
            { name: "FxBeam", prop: aliens.Beam, at: [0, -.044, 0], scale: [1, .44, 1], move: t => { const on = hump(t, .02, .1, .78, .84); return { scale: [on * (1 + .04 * sin(t, 12)), Math.max(.02, on), on * (1 + .04 * sin(t, 12))] }; } },
          ],
        }),
        slot("Daisy", aliens.Daisy, 0, .005, 0, .1, 1.05, { move: t => ({ at: [0, .2 * up(t) + .01 * sin(t, 3) * up(t), 0], turn: [-.25 * up(t) * sin(t, 2), TAU * ease((t - .12) / .7), .2 * up(t) * sin(t, 3)] }) }),
        slot("Barn", aliens.Barn, -.25, 0, -.13, .35, 1.2, { move: () => ({}) }),
        slot("Tractor", aliens.Tractor, .27, .01, .12, -.4, 1.05),
        slot("Martian", aliens.Martian, .27, 0, -.12, .25, 1.12),
        slot("Hen", aliens.Hen, .13, .0, .18, -.2, .92),
        slot("Tower", aliens.Tower, -.27, 0, .13, 0, 1.15, { move: () => ({}) }),
        slot("Pig", aliens.Pig, -.12, 0, .19, .6, .92),
        slot("Corn", aliens.Corn, .16, -.01, -.19, .2, 1, { lean: [0, -.1] }),
        slot("Pumpkin", aliens.Pumpkin, .35, 0, 0, 0, .8),
        slot("Hay", aliens.Hay, -.09, .01, -.19, .1, .95),
        slot("Fence", aliens.Fence, -.33, .0, 0, 0, .8, { move: () => ({}) }),
      ],
    });
  },
  "claw-machine": () => {
    // Glide over, drop, grab the star, carry it across, let go, glide home.
    const X = t => .1 - .22 * ease((t - .44) / .16) + .22 * ease((t - .84) / .13);
    const Z = t => .09 * ease((t - .02) / .1) - .17 * ease((t - .46) / .15) + .08 * ease((t - .84) / .13);
    const drop = t => .055 + .125 * hump(t, .13, .26, .32, .43) + .05 * hump(t, .62, .68, .74, .82);
    const shut = t => hump(t, .27, .31, .69, .73);
    const held = t => t > .275 && t < .7;
    // Snapped poles, rails and both signs.
    const chunks = breakUp(claw.Crane, ([x, y, z]) => {
      const s = Math.sign(x), side = Math.sign(z);
      if (Math.abs(z) < .05) return Math.abs(x) < .05 ? "" : (y > .52 ? "sign" : "end") + s;
      if (Math.abs(x) < .05) return "rail" + side;
      return "pole" + s + side + (y > .24);
    });
    basket("claw-machine", {
      chunks,
      bed: claw.Bed, lift: .07, top: .175, loop: 8, hop: .006, slots: [
        slot("Crane", claw.Crane, 0, .02, 0, -FRONT, 1, {
          move: t => ({ at: [0, .0015 * sin(t, 8), 0] }),
          parts: [
            { name: "BulbsA", prop: claw.bulbs(0), step: true, move: t => ({ scale: Math.floor(t * 16) % 2 ? .0001 : 1 }) },
            { name: "BulbsB", prop: claw.bulbs(1), step: true, move: t => ({ scale: Math.floor(t * 16) % 2 ? 1 : .0001 }) },
            { name: "Bridge", prop: claw.Bridge, at: [0, .5, 0], move: t => ({ at: [X(t), 0, 0] }), children: [
              { name: "Trolley", prop: claw.Trolley, move: t => ({ at: [0, 0, Z(t)] }), children: [
                { name: "Cable", prop: claw.Cable, at: [0, -.03, 0], move: t => ({ scale: [1, drop(t), 1] }) },
                { name: "Hub", prop: claw.Hub, at: [0, -.05, 0], move: t => ({ at: [0, -drop(t), 0], turn: [0, .5 * sin(t, 2), 0] }), children: [
                  ...[0, 1, 2].map(i => ({ name: "Arm" + i, turn: [0, i * TAU / 3, 0], children: [{ name: "Finger" + i, prop: claw.Finger, at: [.018, -.012, 0], turn: [0, 0, .5], move: t => ({ turn: [0, 0, -.42 * shut(t)] }) }] })),
                  { name: "FxPrize", prop: claw.Star, at: [0, -.14, 0], scale: .72, step: true, move: t => ({ scale: held(t) ? 1 : .0001 }) },
                ] },
              ] },
            ] },
          ],
        }),
        slot("Bunny", claw.Bunny, .19, .0, -.11, .25, 1.02),
        slot("Bear", claw.Bear, -.16, 0, .1, -.3 + PI, 1.05),
        slot("Frog", claw.Frog, .2, 0, .1, -.2, 1),
        slot("Cat", claw.Cat, -.17, 0, -.1, .4 + PI, 1.02),
        slot("Octo", claw.Octo, .03, .01, .1, -.5, .95),
        slot("Penguin", claw.Penguin, .03, 0, -.12, .5, .95),
        slot("Unicorn", claw.Unicorn, -.06, .02, 0, -.1, 1),
        slot("Shark", claw.Shark, .31, .01, 0, .05, .85),
        slot("CapsuleA", claw.capsule("aqua", "star"), .12, .03, 0, 0, 1, { lean: [.3, .3] }),
        slot("Star", claw.Star, .11, .05, .02, .2, .8, { lean: [-.5, 0] }),
        slot("CapsuleB", claw.capsule("yellow", "heart"), -.28, .03, 0, PI, 1, { lean: [.3, -.3] }),
      ],
    });
  },
  jackpot: () => {
    // Pull, spin, stop left to right on 7 7 7, then the coins fly.
    const reel = (i, t) => TAU * (3 + i) * Math.min(1, ease(Math.max(0, t - .07) / (.26 + i * .09)) );
    const won = t => hump(t, .54, .56, .93, .98);
    const flash = (t, odd) => won(t) > .5 ? Math.floor(t * 48) % 2 === odd : Math.floor(t * 16) % 2 === odd;
    const coin = i => {
      const a = i * 2.4 + .4, start = .54 + (i % 4) * .035;
      return { name: "FxCoin" + i, prop: jackpot.Coin, at: [0, .27, 0], scale: 1.05, move: t => {
        const u = (t - start) / .26;
        if (u <= 0 || u >= 1) return { scale: .0001 };
        return { at: [Math.cos(a) * .27 * u, .75 * u * (1 - u) * 1.25 - .13 * u, Math.sin(a) * .2 * u], turn: [u * 15 + i, a, 0], scale: Math.min(1, u * 9) };
      } };
    };
    // Crown, roof, base, both walls and the bars between the reels.
    const chunks = breakUp(jackpot.Slots, ([x, y]) => y > .234 ? "crown" : y > .185 ? "roof" : y < .072 ? "base" : Math.abs(x) > .06 ? "wall" + Math.sign(x) : "bar" + Math.sign(x));
    basket("jackpot", {
      chunks,
      bed: jackpot.Bed, lift: .1, top: .165, loop: 6, hop: .005, slots: [
        slot("Slots", jackpot.Slots, .0, .01, 0, 0, 1.18, {
          move: t => ({ at: [0, .001 * sin(t, 1) + .012 * won(t) * Math.abs(sin(t, 12)), 0], turn: [0, 0, .025 * won(t) * sin(t, 12)] }),
          parts: [
            ...[0, 1, 2].map(i => ({ name: "Reel" + i, prop: jackpot.Reel, at: [(i - 1) * .075, .132, 0], move: t => ({ turn: [reel(i, t), 0, 0] }) })),
            { name: "Lever", prop: jackpot.Lever, at: [.168, .12, 0], move: t => ({ turn: [1.5 * hump(t, .01, .06, .08, .15), 0, 0] }) },
            { name: "BulbsA", prop: jackpot.bulbs(0), step: true, move: t => ({ scale: flash(t, 0) ? 1 : .0001 }) },
            { name: "BulbsB", prop: jackpot.bulbs(1), step: true, move: t => ({ scale: flash(t, 1) ? 1 : .0001 }) },
            { name: "FxStar", prop: jackpot.Star, at: [0, .36, 0], move: t => ({ turn: [0, TAU * 2 * t, 0], scale: 1 + .35 * won(t) * Math.abs(sin(t, 6)) }) },
            ...Array.from({ length: 6 }, (_, i) => coin(i)),
          ],
        }),
        // The cat, trophy and cash arrive with the second stage, so each fill shows.
        slot("Bars", jackpot.Bars, .19, .0, -.19, 1.3, .85),
        slot("Chips", jackpot.chips("blue", "aqua", 7), -.25, 0, .15, 0, 1.15),
        slot("Clover", jackpot.Clover, .34, .01, 0, 0, 1),
        slot("LuckyCat", jackpot.LuckyCat, .26, 0, .12, -.25, 1.02, { parts: [{ name: "Paw", prop: jackpot.Paw, at: [.06, .085, .015], turn: [0, 0, -.2], move: t => ({ turn: [.55 * sin(t, 6), 0, 0] }) }] }),
        slot("Trophy", jackpot.Trophy, -.24, 0, -.12, PI, 1.2),
        slot("Cash", jackpot.Cash, -.02, .02, .19, .1, .95),
        slot("Ruby", jackpot.Ruby, -.18, .01, .06, 0, .95, { lean: [.2, .2], move: t => ({ at: [0, .006 * sin(t, 3), 0], turn: [0, TAU * t, 0] }) }),
        slot("RedDie", jackpot.die("red", "white"), .27, .02, -.12, .4, 1, { lean: [.12, .15] }),
        slot("CoinBig", jackpot.CoinBig, .13, .02, .18, -.3, .95, { lean: [-.2, .1] }),
        slot("Cherries", jackpot.Cherries, -.12, .01, -.19, 2.6, .95),
        slot("WhiteDie", jackpot.die("white", "ink"), -.32, .01, 0, .5, .85, { lean: [.2, -.2] }),
      ],
    });
  },
  groceries: async () => {
    function save(name, { glb, triangles }) {
      writeFileSync(new URL(`groceries/${name}.glb`, OUT), glb);
      console.log(("groceries/" + name).padEnd(24), String(Math.round(glb.length / 1024)).padStart(5), "KB", String(triangles).padStart(7), "triangles");
    }
    for (const [name, prop] of Object.entries(groceries)) {
      save(name, writeGlb(name, [{ name, prop }]));
    }
    save("baguette", await buildBaguette());
  },
};

mkdirSync(new URL("groceries/", OUT), { recursive: true });
const wanted = process.argv.slice(2);
for (const id of wanted) if (!BASKETS[id]) throw new Error(`No basket called ${id}. Choose from ${Object.keys(BASKETS).join(", ")}.`);
for (const id of wanted.length ? wanted : Object.keys(BASKETS)) await BASKETS[id]();
