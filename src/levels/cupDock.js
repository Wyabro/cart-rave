// The Chapter 1 soundstage. No gameplay geometry, lights or cameras are shared
// with the arena loading behind the scene. Each scene builds only the sets it
// visits, all at the origin. The shot decides which one is standing.
import * as T from "three";
import { createSetKit, disposeSet } from "./cupSetKit.js";

const ink = 0x17142a, steel = 0x8792ab, cream = 0xffe9bd, amber = 0xffa31f;
const red = 0xe02f2b, teal = 0x1fe5e0, pink = 0xff3aa2, violet = 0x8b4dff, kraft = 0xb9773f;
const flat = [-Math.PI / 2, 0, 0];

/** The little red cart pusher. Nobody on screen ever names him. */
function attendant(root, { group, box, disk, glow, bake }) {
  const p = group(root);
  box(p, red, 0, .57, 0, 1.72, .83, .94, { r: .18 });
  box(p, ink, 0, .31, 0, 1.88, .21, .99, { r: .07, surf: "rubber" });
  box(p, 0xb81f22, .3, .985, 0, .92, .05, .74, { r: .02 });
  box(p, steel, -.42, 1.1, 0, .11, .99, .57, { r: .04, surf: "steel" });
  box(p, 0xff6a14, -.39, 1.25, 0, .39, .62, .77, { r: .09 });
  box(p, ink, -.39, 1.601, 0, .19, .088, .68, { r: .03, surf: "rubber" });
  box(p, ink, -.39, 1.524, .385, .101, .054, .072);
  for (const z of [-.393, .393]) box(p, cream, -.39, 1.27, z, .4, .104, .02);
  box(p, cream, -.19, 1.27, 0, .02, .104, .77);
  box(p, ink, .21, .79, .454, .84, .24, .09, { r: .04 });
  for (const x of [.034, .39]) glow(p, cream, x, .79, .507, .19, .05, .02, 1.6);
  const hubs = [];
  for (const x of [-.55, .55]) {
    const hub = group(p, x, .24, 0);
    hubs.push(hub);
    disk(hub, ink, 0, 0, 0, .25, 1.02, { surf: "rubber" });
    disk(hub, steel, 0, 0, .515, .14, .054, { surf: "steel" });
    for (let i = 0; i < 4; i++) disk(hub, ink, Math.sin(i * 1.57) * .08, Math.cos(i * 1.57) * .08, .546, .024, .02);
  }
  for (let i = 0; i < 3; i++) box(p, ink, -.66 + i * .09, .63, .463, .048, .22, .017);
  glow(p, cream, .868, .63, .12, .03, .19, .44, 2.4);
  const tool = group(p, .8, .7, .29);
  disk(tool, ink, 0, 0, 0, .093, .17, { surf: "rubber" });
  box(tool, steel, .31, 0, 0, .74, .082, .072, { r: .02, surf: "steel" });
  box(tool, steel, .632, 0, 0, .081, .198, .083, { surf: "steel" });
  for (const s of [-1, 1]) box(tool, steel, .71, s * .084, 0, .21, .062, .075, { surf: "steel", rot: [0, 0, s * .22] });
  const mop = group(p, .72, .74, .52);
  disk(mop, 0xc69a5b, 0, .34, 0, .035, 1.9, { rot: [0, 0, 0], sides: 10 });
  box(mop, steel, 0, -.62, 0, .34, .07, .16, { surf: "steel" });
  for (let i = 0; i < 9; i++) box(mop, i % 2 ? 0xe9e2cf : 0xc9c2b2, -.16 + i * .04, -.67, (i % 3 - 1) * .05, .035, .2, .07, { surf: "card", rot: [.1 * (i % 3 - 1), 0, (i - 4) * .1] });
  mop.visible = false;
  bake(p);
  return { p, tool, mop, hubs };
}

/** Lit windows far enough away to melt into discs of light. */
function city(parent, kit, { z = -21, dawn = 0, y = 0, wide = 46 } = {}) {
  const { group, box, glow, random } = kit;
  const town = group(parent, 0, y, z);
  const rnd = random(41);
  const colors = [amber, 0xffd58a, pink, violet, 0x59b8ff, 0xffb35c];
  for (let row = 0; row < (dawn ? 2 : 3); row++) {
    for (let x = -wide / 2 + row; x < wide / 2; x += 2.7 + rnd() * 1.5) {
      const h = (4.2 + rnd() * 5.5 + row * 2.6) * (dawn ? .5 : 1), w = 2.3 + rnd() * 1.1, at = -row * 3.4;
      box(town, [0x251c3f, 0x1c1838, 0x2d1d47][row], x, h / 2, at, w, h, 1.6);
      for (let wy = .8; wy < h - .3; wy += .62) {
        for (let wx = -w / 2 + .32; wx < w / 2 - .1; wx += .46) {
          if (rnd() > .37) continue;
          glow(town, colors[(rnd() * colors.length) | 0], x + wx, wy, at + .82, .2, .27, .02, (1.1 + rnd() * 2.6) * (1 - dawn * .3));
        }
      }
    }
  }
  if (dawn) {
    // Bands of sky. Hot at the roofs, still night above.
    const bands = [[0xff7a3d, 3.4, 1.3], [0xf2508a, 7.4, .72], [0x7b3f9f, 12.6, .4], [0x2e2363, 20, .3]];
    bands.forEach(([color, h, level], i) => glow(town, color, 0, h, -11 - i * .2, wide * 1.7, 5.6 + i * 1.6, .1, level));
  }
  return town;
}

function carton(kit, parent, x, y, z, w, h, d, i = 0) {
  const { box } = kit;
  box(parent, [0xa35a35, 0xb36a3c, 0x93502f, 0xbd7a45][i % 4], x, y + h / 2, z, w, h, d, { r: .02, surf: "card" });
  box(parent, 0xd8a565, x, y + h / 2, z, w * .15, h + .006, d + .006, { surf: "card" });
  box(parent, cream, x + w * .24, y + h * .58, z + d / 2 + .004, w * .26, h * .24, .006, { surf: "card" });
  for (let j = 0; j < 2; j++) box(parent, ink, x + w * .24, y + h * (.55 + j * .07), z + d / 2 + .009, w * .19, .012, .004);
}

function stack(kit, parent, x, z, columns, rows, seed) {
  const rnd = kit.random(seed);
  kit.box(parent, 0x7a5434, x, .09, z, columns * 1.02 + .1, .06, 1.12, { surf: "card" });
  for (const s of [-1, 0, 1]) kit.box(parent, 0x65432a, x + s * columns * .46, .035, z, .13, .07, 1.1, { surf: "card" });
  for (let c = 0; c < columns; c++) {
    const count = rows - (rnd() < .3 ? 1 : 0);
    for (let r = 0; r < count; r++) carton(kit, parent, x + (c - (columns - 1) / 2) * 1.02 + rnd() * .03, .12 + r * .76, z + rnd() * .06, .98, .74, 1, (rnd() * 9) | 0);
  }
}

function floor(parent, kit, { surf = "concrete", color = 0x6d6a86, lines = amber, w = 46, d = 46 } = {}) {
  kit.box(parent, color, 0, -.1, 0, w, .2, d, { surf });
  if (!lines) return;
  for (const s of [-1, 1]) kit.box(parent, lines, s * 3.7, .003, -1, .11, .008, 19);
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) kit.box(parent, 0xbfb8cc, s * 4.15, .003, -8 + i * 1.6, .42, .008, .1, { rot: [0, s * .5, 0] });
}

function rollerDoor(kit, parent, width, height, words) {
  const door = kit.group(parent);
  const slats = Math.ceil(height / .4);
  for (let i = 0; i < slats; i++) {
    kit.box(door, i % 2 ? 0x59536f : 0x635d7a, 0, .2 + i * .4, 0, width, .375, .09, { r: .03, surf: "steel" });
  }
  kit.box(door, amber, 0, .06, .07, width, .13, .1);
  for (let i = 0; i < width * 2.4; i++) kit.box(door, ink, -width / 2 + .2 + i * .42, .06, .124, .17, .13, .005, { rot: [0, 0, .5] });
  if (words) kit.sign(door, 0, height * .52, .06, width * .66, width * .19, words, { bg: "#241d38", fg: "#ffd98a" });
  return door;
}

/** Receiving. The bay looks out on the city, or into the back of a truck. */
function dock(root, kit, { dawn = 0, board = false, truckInBay = false } = {}) {
  const { group, box, glow, sign, tube, ball } = kit;
  const set = group(root);
  floor(set, kit);
  const town = city(set, kit, { dawn });
  // Back wall and portal.
  const wall = group(set, 0, 0, -5.4);
  for (const s of [-1, 1]) {
    box(wall, 0x4a3f63, s * 8.1, 3.4, 0, 9, 6.8, .4, { surf: "concrete" });
    box(wall, 0x2e2844, s * 3.55, 2.5, .24, .34, 5, .3, { surf: "steel", r: .04 });
    glow(wall, teal, s * 3.34, 2.4, .41, .07, 4.6, .05, 3.2);
    for (let i = 0; i < 7; i++) box(wall, i % 2 ? ink : amber, s * 3.55, .2 + i * .32, .4, .36, .3, .03);
    for (let i = 0; i < 3; i++) ball(wall, i === 1 ? amber : i ? teal : red, s * 3.95, 3.6 - i * .34, .26, .1, { glow: 2 });
  }
  box(wall, 0x4a3f63, 0, 6, 0, 7.4, 1.7, .4, { surf: "concrete" });
  box(wall, 0x2e2844, 0, 5.05, .24, 7.4, .3, .32, { surf: "steel" });
  sign(wall, 0, 5.72, .23, 4.6, .72, ["RECEIVING  01"], { bg: "#20183a", fg: "#ffe3a0", lit: 1.05 });
  sign(wall, 5.35, 3.5, .23, 1.7, 1.1, [["DAYS SINCE", "#231733", .7], ["INCIDENT  0", "#c4202c", 1]], { bg: "#f4ecd4" });
  const door = rollerDoor(kit, wall, 6.75, 4.85, ["CART CLASH", "AUTHORIZED PERSONNEL"]);
  door.position.z = .05;
  // Crates and dressing down both sides.
  stack(kit, set, -5.7, -3.3, 3, 4, 3);
  stack(kit, set, 5.9, -3.1, 3, 4, 8);
  stack(kit, set, -6.6, -.6, 2, 3, 12);
  stack(kit, set, 6.7, -.4, 2, 3, 17);
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) glow(set, [pink, teal, violet][i % 3], s * (9.4 - i * .1), 1.5, -4.9 + i * 1.7, .06, 1.7, .06, 2.6);
  }
  for (let i = 0; i < 4; i++) box(set, 0x2a2440, 0, 6.5, -4 + i * 2.6, 22, .2, .22, { surf: "steel" });
  // Festoon lights. They were up for the holidays. Nobody took them down.
  for (const [z, sag] of [[-4.6, .7], [-1.4, .85]]) {
    const points = [];
    for (let i = 0; i <= 16; i++) points.push([-8 + i, 6.1 - Math.sin((i % 8) / 8 * Math.PI) * sag, z]);
    tube(set, ink, .018, points, { segments: 60 });
    points.forEach(([x, y, zz], i) => ball(set, [0xffc46b, amber, 0xff8f5a][i % 3], x, y - .09, zz, .065, { glow: 4.5 }));
  }
  let bay = null;
  if (truckInBay) {
    bay = group(set, 0, 0, -8.6);
    box(bay, 0x3b3452, 0, .02, 0, 6.2, .1, 6, { surf: "steel" });
    for (const s of [-1, 1]) for (let i = 0; i < 10; i++) box(bay, 0x5a5273, s * 3.1, 2.4, -2.9 + i * .62, .1 + (i % 2) * .05, 4.8, .5, { surf: "steel" });
    box(bay, 0x453d5e, 0, 2.4, -3, 6.2, 4.8, .1, { surf: "steel" });
    box(bay, 0x3b3452, 0, 4.8, 0, 6.2, .1, 6, { surf: "steel" });
    for (const s of [-1, 1]) glow(bay, cream, s * 1.5, 4.7, 0, .16, .06, 4.6, 5);
  }
  let screen = null;
  if (board) {
    screen = group(set, -2.75, 3.62, -1.9);
    box(screen, 0x0d0a16, 0, 0, -.08, 3.9, 2, .16, { r: .06 });
    for (const s of [-1, 1]) box(screen, steel, s * 1.4, 1.7, -.08, .06, 1.6, .06, { surf: "steel" });
    for (let i = 0; i < 3; i++) ball(screen, [teal, amber, red][i], 2.13, .5 - i * .42, .02, .08, { glow: 2.2 });
    sign(screen, 0, 0, .012, 3.6, 1.72, [["PRODUCE PROBLEMS", "#54e8dc", .62], ["CART #128", "#ffd23c", 1.25],
      ["FINISHED AHEAD OF", "#f3ecff", .5], ["KEVIN", "#69d9ff", 1.15]], { bg: "#0b0815", border: false, lit: 1.25 });
  }
  return { set, door, town, bay, screen };
}

/** A long store aisle with four banks of lights. */
function aisle(root, kit, { shutterZ = -9, closing = false, blueLight = false } = {}) {
  const { group, box, glow, disk, ball, sign, shaft, random } = kit;
  const set = group(root);
  kit.box(set, 0x8d8798, 0, -.1, -7, 24, .2, 40, { surf: "concrete" });
  for (let i = 0; i < 15; i++) box(set, 0x6e6880, 0, .002, 5 - i * 2, 7.4, .006, .035);
  for (const s of [-1, 1]) box(set, 0x3f8f6b, s * 3.5, .003, -7, .16, .007, 34);
  const rnd = random(7);
  const fruit = [[0xffc81a, 1], [0xe2362c, 1], [0x57b53b, 1], [0xff8a1c, 1], [0x7a3fa0, .8], [0xc9e04a, 1]];
  for (const s of [-1, 1]) {
    for (let bay = 0; bay < 7; bay++) {
      const z = 2.6 - bay * 3.3, x = s * 5.05;
      for (const e of [-1.6, 1.6]) box(set, 0x35564e, x, 2.1, z + e, 1.5, 4.2, .09, { surf: "steel" });
      box(set, 0x243c39, x + s * .8, 2.1, z, .06, 4.2, 3.2, { surf: "steel" });
      for (let shelf = 0; shelf < 4; shelf++) {
        const y = .34 + shelf * 1.05;
        box(set, 0x3f665c, x, y, z, 1.6, .07, 3.2, { surf: "steel" });
        box(set, shelf % 2 ? cream : 0xffc93d, x - s * .815, y, z, .03, .12, 3.18);
        for (let i = 0; i < 5; i++) if (rnd() < .5) box(set, 0xffffff, x - s * .835, y, z - 1.3 + i * .62, .012, .085, .2);
        if (shelf === 0 && bay < 5) {
          // Slanted produce crates at basket height.
          for (let c = 0; c < 2; c++) {
            const zz = z - .78 + c * 1.56;
            const [color, squash] = fruit[(rnd() * fruit.length) | 0];
            box(set, 0x9a6a3c, x - s * .16, y + .2, zz, 1.3, .32, 1.42, { surf: "card" });
            for (let a = 0; a < 4; a++) for (let b = 0; b < 5; b++) {
              ball(set, color, x - s * (.66 - a * .3) + rnd() * .05, y + .4 + a * .06 + rnd() * .04, zz - .54 + b * .27, .15, { squash });
            }
          }
        } else {
          for (let c = 0; c < 4; c++) {
            const zz = z - 1.2 + c * .8, h = .5 + rnd() * .34;
            if (rnd() < .12) continue;
            if (rnd() < .42) carton(kit, set, x, y + .04, zz, 1.1, h, .7, (rnd() * 9) | 0);
            else for (let k = 0; k < 3; k++) {
              disk(set, [red, 0x2f8f8a, 0xf0b32a, 0x3a5bb5, 0xefe5cf][(rnd() * 5) | 0], x - s * .5, y + .3, zz - .25 + k * .25, .115, .5, { rot: [0, 0, 0], sides: 12 });
            }
          }
        }
      }
    }
  }
  const banks = [];
  for (let i = 0; i < 4; i++) {
    const bank = group(set, 0, 5.1, 1.6 - i * 6);
    for (const x of [-1.7, 1.7]) {
      box(bank, 0x2b2c3c, x, .1, 0, .5, .12, 3.2, { surf: "steel" });
      for (const h of [-1.3, 1.3]) box(bank, ink, x, .9, h, .025, 1.6, .025);
      glow(bank, 0xfff2d2, x, .02, 0, .34, .05, 3, 4.6);
    }
    banks.push(bank);
  }
  for (let i = 0; i < 6; i++) box(set, 0x232033, 0, 6.6, 4 - i * 4.4, 14, .3, .2, { surf: "steel" });
  box(set, 0x1b182a, 0, 7, -7, 16, .1, 38);
  // End wall with the clock.
  const end = group(set, 0, 0, -20.5);
  box(end, 0x2f5a50, 0, 3.5, -.2, 16, 7, .3, { surf: "concrete" });
  sign(end, 0, 5.4, .02, 6.6, .92, ["FRESH PRODUCE"], { bg: "#0c4233", fg: "#ffd765", lit: .9 });
  const clock = group(set, 0, 0, 0);
  disk(clock, 0x20202c, 0, 0, 0, .98, .16, { surf: "steel", sides: 48 });
  disk(clock, 0xfff5dc, 0, 0, .085, .88, .02, { sides: 48 });
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    box(clock, ink, Math.sin(a) * .74, Math.cos(a) * .74, .1, i % 3 ? .035 : .06, i % 3 ? .11 : .19, .012, { rot: [0, 0, -a] });
  }
  const hands = [[.075, .42, 0x1d1828], [.055, .66, 0x1d1828], [.022, .74, red]].map(([w, l, color], i) => {
    const hand = group(clock, 0, 0, .112 + i * .012);
    box(hand, color, 0, l / 2 - .07, 0, w, l, .012);
    return hand;
  });
  disk(clock, red, 0, 0, .15, .05, .02);
  sign(clock, 0, -1.42, .02, 2.5, .62, ["CLOSING  10 PM"], { bg: "#f7efd9", fg: "#a91f2a" });
  clock.position.set(-1.35, 3.55, closing ? -8.6 : -20.2);
  if (closing) {
    box(set, 0x2f5a50, -1.35, 3.3, -8.86, 4.4, 4.4, .22, { surf: "concrete" });
    for (const s of [-1, 1]) box(set, 0x35564e, -1.35 + s * 2.2, 2.75, -8.8, .2, 5.5, .3, { surf: "steel" });
  }
  // Management's shutter.
  const gate = group(set, 0, 0, shutterZ);
  const curtain = group(gate);
  for (let i = 0; i < 13; i++) box(curtain, i % 2 ? 0x2d7a5c : 0x338a68, 0, .2 + i * .4, 0, 6.9, .375, .09, { r: .03, surf: "steel" });
  box(curtain, 0xe4b030, 0, .05, .02, 6.9, .12, .16, { surf: "steel" });
  sign(curtain, 0, 2.5, .06, 4.3, 1.24, ["PRODUCE", ["MANAGEMENT ONLY", "#ffd765", .7]], { bg: "#0c3b2f", fg: "#f9f1d8" });
  for (const s of [-1, 1]) {
    box(gate, 0xe4b030, s * 3.6, 2.8, 0, .26, 5.6, .4, { surf: "steel" });
    box(gate, 0x203630, s * 5.4, 3.5, -.05, 3.4, 7, .3, { surf: "concrete" });
  }
  box(gate, 0xe4b030, 0, 5.5, 0, 7.4, .5, .5, { surf: "steel" });
  box(gate, 0x203630, 0, 6.6, -.05, 7.4, 1.8, .3, { surf: "concrete" });
  gate.visible = false;
  let blue = null;
  if (blueLight) {
    blue = group(set, 0, 0, 0);
    box(blue, 0x20263f, 0, 4.7, 0, .7, .3, .7, { r: .08, surf: "steel" });
    disk(blue, 0x2d7dff, 0, 4.46, 0, .28, .2, { glow: 7, rot: [0, 0, 0] });
    blue.userData.shaft = shaft(blue, 0x2a78ff, 0, 2.35, 0, 1.55, 4.3, .34);
    const pool = disk(blue, 0x2563ff, 0, .012, 0, 1.55, .01, { glow: .62, rot: [0, 0, 0], sides: 48 });
    pool.userData.still = false;
    pool.material = new T.MeshBasicMaterial({ color: 0x2a6bff, transparent: true, opacity: .42, depthWrite: false, blending: T.AdditiveBlending });
    const ring = new T.Mesh(new T.TorusGeometry(1.55, .035, 8, 60), new T.MeshBasicMaterial({ color: new T.Color(0x49a0ff).multiplyScalar(3) }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .03;
    blue.add(ring);
  }
  return { set, banks, clock, hands, gate, curtain, blue };
}

/** Inside the delivery truck. Street lights slide across the ribs. */
function hold(root, kit) {
  const { group, box, glow, sign, disk, tube } = kit;
  const set = group(root);
  const van = group(set);
  box(van, 0x6b5a4c, 0, -.1, 0, 10.4, .2, 5, { surf: "card" });
  for (let i = 0; i < 9; i++) box(van, 0x4f4138, 0, .003, -2 + i * .5, 10.4, .008, .03);
  for (let i = 0; i < 17; i++) box(van, i % 2 ? 0x6f5d7d : 0x7b6989, -5 + i * .62, 1.9, -2.05 - (i % 2) * .07, .6, 3.8, .1, { surf: "steel" });
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) box(van, i % 2 ? 0x6f5d7d : 0x7b6989, s * (5.2 + (i % 2) * .06), 1.9, -2 + i * .6, .1, 3.8, .58, { surf: "steel" });
  box(van, 0x4a3f5c, 0, 3.85, 0, 10.6, .12, 5, { surf: "steel" });
  for (const y of [.95, 2.2]) box(van, 0xd6cfe0, 0, y, -1.96, 10.2, .1, .06, { surf: "steel" });
  for (const x of [-3.7, -1.2, 1.3, 3.8]) {
    tube(van, amber, .035, [[x, 2.2, -1.9], [x + .1, 1.7, -1.8], [x + .3, 1.05, -1.75], [x + .32, .5, -1.85]], { surf: "card" });
    box(van, steel, x, 2.2, -1.88, .16, .2, .09, { surf: "steel" });
  }
  sign(van, -3.1, 2.98, -1.93, 2.3, .8, ["NO STANDING", ["NO SITTING", "#b3202c", 1]], { bg: "#f5edd6" });
  sign(van, 3.25, 2.98, -1.93, 2, .72, ["CAPACITY 4"], { bg: "#ffc93a" });
  const lamp = group(van, 0, 3.75, .2);
  tube(lamp, ink, .02, [[0, 0, 0], [0, -.3, 0], [0, -.55, 0]]);
  disk(lamp, 0x2f7a6e, 0, -.62, 0, .34, .2, { rot: [0, 0, 0], top: .1, surf: "steel" });
  disk(lamp, 0xffe2a4, 0, -.74, 0, .13, .06, { rot: [0, 0, 0], glow: 9 });
  const gleam = group(van);
  for (let i = 0; i < 3; i++) glow(gleam, 0xffb66b, i * 6.4, 2.75, -1.985, .8, .32, .01, 1.5);
  return { set, van, lamp, gleam };
}

/** Freight elevator, with the hallway it was never meant to open on. */
function lift(root, kit) {
  const { group, box, glow, sign, disk, ball, shaft } = kit;
  const set = group(root);
  const cab = group(set);
  box(cab, 0x5b5a70, 0, -.1, -.3, 8, .2, 6.4, { surf: "steel" });
  for (let i = 0; i < 13; i++) for (let j = 0; j < 10; j++) box(cab, 0x77768e, -3.6 + i * .6, .006, -3.1 + j * .62, .2, .012, .05, { surf: "steel", rot: [0, (i + j) % 2 ? .8 : -.8, 0] });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(cab, i % 2 ? 0x4d5674 : 0x586283, s * 3.95, 2.1, -3 + i * 1.05, .1, 4.2, 1, { surf: "steel", r: .03 });
    box(cab, 0xd0a13a, s * 3.84, 1.05, -.4, .1, .16, 6);
    box(cab, 0xc8c4d6, s * 3.78, 1.5, -.4, .09, .09, 6, { surf: "steel" });
  }
  for (let i = 0; i < 8; i++) box(cab, i % 2 ? 0x4d5674 : 0x586283, -3.5 + i, 2.1, -3.5, .96, 4.2, .1, { surf: "steel", r: .03 });
  for (let i = 0; i < 20; i++) box(cab, i % 2 ? ink : amber, -3.8 + i * .4, .28, -3.43, .42, .32, .03);
  sign(cab, -1.9, 2.75, -3.42, 2.4, 1.1, ["FREIGHT ONLY", ["NO RIDERS", "#b3202c", 1.1]], { bg: "#f2ead2" });
  box(cab, 0x35374f, 0, 4.3, -.3, 8, .16, 6.4, { surf: "steel" });
  const lights = group(cab, 0, 4.2, -.6);
  for (const x of [-1.8, 1.8]) glow(lights, 0xdff2ff, x, 0, 0, .3, .05, 3.4, 5);
  // Doors toward +Z and the control panel beside them.
  const doors = [-1, 1].map(s => {
    const leaf = group(cab, s * 1.45, 0, 2.75);
    for (let i = 0; i < 4; i++) box(leaf, i % 2 ? 0x7b7f97 : 0x8a8ea6, (i - 1.5) * .725, 2.05, 0, .71, 4.1, .1, { surf: "steel", r: .02 });
    box(leaf, amber, s * -1.4, 2.05, .01, .08, 4.1, .13);
    return leaf;
  });
  for (const s of [-1, 1]) box(cab, 0x434a66, s * 3.5, 2.1, 2.8, 1.1, 4.2, .24, { surf: "steel" });
  box(cab, 0x434a66, 0, 4.4, 2.8, 8, .6, .24, { surf: "steel" });
  const panel = group(cab, 3.33, 1.62, 2.62);
  panel.rotation.y = Math.PI;
  box(panel, 0xb9b7c6, 0, 0, 0, .86, 1.32, .08, { surf: "steel", r: .03 });
  sign(panel, 0, .5, .046, .7, .2, ["FLOOR"], { bg: "#2a2438", fg: "#ffd98a", border: false });
  for (let i = 0; i < 4; i++) disk(panel, 0xf4ecd6, -.2 + (i % 2) * .4, .24 - (i >> 1) * .24, .06, .08, .04, { glow: i === 3 ? 2.4 : .5 });
  sign(panel, 0, -.27, .046, .74, .15, ["EMERGENCY ASSISTANCE"], { bg: "#b3202c", fg: "#fff4dc", border: false });
  const alarm = group(panel);
  alarm.name = "Alarm";
  disk(alarm, 0xff2f28, 0, -.47, .046, .22, .012, { glow: 5 });
  const button = group(panel, 0, -.47, .06);
  disk(button, red, 0, 0, 0, .13, .09, { glow: 1.3 });
  const dial = group(cab, 0, 4.42, 2.66);
  dial.rotation.y = Math.PI;
  sign(dial, 0, 0, .02, 2.2, .44, ["B1  1  2  3  ROOF"], { bg: "#1a1428", fg: "#ffc24b", lit: 1.1 });
  // The hallway. Beige, bright and completely ordinary.
  const hall = group(set, 0, 0, 2.95);
  box(hall, 0xb4a88f, 0, -.09, 6, 7, .18, 12.4, { surf: "concrete" });
  box(hall, 0x7b2f3b, 0, .008, 6, 2.6, .012, 12.2, { surf: "card" });
  for (const s of [-1, 1]) {
    box(hall, 0xd9ccb0, s * 3.4, 2.1, 6, .16, 4.2, 12.4, { surf: "concrete" });
    box(hall, 0x6b4a35, s * 3.3, .16, 6, .06, .3, 12.4);
    for (let i = 0; i < 3; i++) {
      box(hall, 0x70462e, s * 3.3, 1.4, 2.6 + i * 3.6, .08, 2.8, 1.3);
      box(hall, 0xd6b04a, s * 3.23, 1.35, 3.05 + i * 3.6, .06, .1, .1, { surf: "steel" });
    }
  }
  box(hall, 0xd9ccb0, 0, 2.1, 12.1, 7, 4.2, .16, { surf: "concrete" });
  box(hall, 0xe7ddc6, 0, 4.25, 6, 7, .1, 12.4);
  for (let i = 0; i < 4; i++) glow(hall, 0xfffbe9, 0, 4.17, 1.6 + i * 3, 2.3, .05, .7, 3.2);
  sign(hall, 0, 2.7, 12, 3.8, 1.4, ["CORPORATE", ["RESTRICTED FLOOR", "#b3202c", .62]], { bg: "#f8f1de", fg: "#2b2140", rot: [0, Math.PI, 0] });
  for (const s of [-1, 1]) {
    disk(hall, 0xa7603b, s * 2.75, .3, 10.6, .34, .6, { rot: [0, 0, 0], top: .42 });
    for (let i = 0; i < 9; i++) box(hall, i % 2 ? 0x2f8a4b : 0x3da45b, s * 2.75 + Math.sin(i * 2.4) * .28, 1.1, 10.6 + Math.cos(i * 2.4) * .28, .12, 1.1, .03, { rot: [Math.cos(i * 2.4) * .4, i, -Math.sin(i * 2.4) * .4] });
  }
  box(hall, 0xf2c53b, 1.55, .36, 3.6, .55, .7, .03, { rot: [-.25, .3, 0] });
  sign(hall, 1.55, .4, 3.57, .42, .36, ["WET", "FLOOR"], { bg: "#f7cc3f", fg: "#231733", border: false, rot: [-.25, Math.PI + .3, 0] });
  const bucket = group(hall, -1.35, 0, 4.7);
  disk(bucket, 0xe6b422, 0, .36, 0, .34, .56, { rot: [0, 0, 0], top: .42 });
  disk(bucket, 0x8fb7c4, 0, .62, 0, .38, .02, { rot: [0, 0, 0] });
  ball(bucket, ink, .25, .06, .2, .07);
  hall.visible = false;
  const beam = shaft(set, 0xfff1cf, 0, 1.9, 2.4, 2.8, 5.2, .1, [Math.PI / 2, 0, 0]);
  beam.visible = false;
  return { set, cab, doors, panel, button, hall, lights, beam, dial };
}

/** Night Shift, seen from the elevator head house. */
function rooftop(root, kit) {
  const { group, box, glow, sign, disk } = kit;
  const set = group(root);
  kit.box(set, 0x545c78, 0, -.1, -2, 30, .2, 24, { surf: "asphalt" });
  const town = city(set, kit, { z: -24, y: -1.5, wide: 60 });
  for (let i = 0; i < 12; i++) box(set, 0x5a5872, -13.8 + i * 2.5, .5, -13.4, 2.44, 1, .6, { surf: "concrete" });
  box(set, 0x7f86a4, 0, 1.03, -13.4, 30, .08, .8, { surf: "steel" });
  const head = group(set, 0, 0, -5.4);
  for (const s of [-1, 1]) box(head, 0x4d5470, s * 3.2, 2.2, 0, 1.5, 4.4, 3, { surf: "concrete" });
  box(head, 0x4d5470, 0, 4.4, 0, 7.9, .9, 3, { surf: "concrete" });
  box(head, 0x222a45, 0, 2, -1.3, 5, 4, .1, { surf: "steel" });
  glow(head, 0xdff2ff, 0, 3.86, .3, 3.4, .06, .4, 5);
  for (let i = 0; i < 10; i++) box(head, i % 2 ? ink : amber, -2.25 + i * .5, 3.96, 1.53, .5, .16, .03);
  const name = group(head, 0, 5.75, .7);
  box(name, 0x141a30, 0, 0, -.12, 7.2, 1.5, .2, { surf: "steel", r: .06 });
  sign(name, 0, 0, .01, 6.9, 1.25, ["NIGHT SHIFT"], { bg: "#101732", fg: "#ffd84a", border: false, lit: 1.9 });
  for (const s of [-1, 1]) box(name, steel, s * 2.7, -1, -.1, .12, 1.1, .12, { surf: "steel" });
  for (const [x, z, r] of [[-7.4, -5, .8], [7.6, -4, .95], [8.2, -8, .7]]) {
    disk(set, 0x828bab, x, .7, z, r, 1.4, { rot: [0, 0, 0], surf: "steel" });
    disk(set, 0x2c3350, x, 1.42, z, r * .86, .08, { rot: [0, 0, 0] });
    for (let i = 0; i < 4; i++) box(set, 0xa8b0cc, x, 1.48, z, r * 1.6, .05, .08, { rot: [0, i * Math.PI / 4, 0], surf: "steel" });
  }
  box(set, 0x6f7898, -7, .8, -9.4, 3.2, 1.6, 2, { surf: "steel", r: .05 });
  // One bolt behind the skyline.
  const bolt = group(set, 5.6, 0, -19);
  let x = 0, y = 15;
  const rnd = kit.random(5);
  while (y > -1) {
    const nx = x + (rnd() - .5) * 2.1, ny = y - 1 - rnd() * 1.1, l = Math.hypot(nx - x, ny - y);
    glow(bolt, 0xd6e4ff, (x + nx) / 2, (y + ny) / 2, 0, .1, l * 1.05, .1, 11, [0, 0, Math.atan2(nx - x, y - ny)]);
    x = nx;
    y = ny;
  }
  bolt.visible = false;
  return { set, town, bolt, head };
}

/** The back door of the club. */
function rave(root, kit) {
  const { group, box, glow, disk, sign, shaft } = kit;
  const set = group(root);
  kit.box(set, 0x39324f, 0, -.1, -3, 30, .2, 26, { surf: "asphalt" });
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) if ((i * 3 + j * 5) % 7 < 3) glow(set, [pink, teal, violet][(i + j) % 3], -6.4 + i * 1.6, .004, -9.6 + j * 1.6, 1.5, .008, 1.5, .34);
  const cones = [];
  for (const s of [-1, 1]) {
    for (let col = 0; col < 2; col++) for (let i = 0; i < 3; i++) {
      const x = s * (4.5 + col * 2.15), y = 1 + i * 2.02, z = -5.3 + col * 1.1;
      box(set, 0x191427, x, y, z, 2.05, 1.96, 1.5, { r: .08, surf: "rubber" });
      for (const c of [-1, 1]) for (const v of [-1, 1]) disk(set, steel, x + c * .89, y + v * .85, z + .76, .045, .03, { surf: "steel" });
      const cone = group(set, x, y, z + .78);
      disk(cone, [pink, teal][(i + col) % 2], 0, 0, 0, .82, .03, { glow: 2.2, sides: 40 });
      disk(cone, 0x0d0a18, 0, 0, .02, .75, .04, { surf: "rubber", sides: 40 });
      disk(cone, 0x4b3a6b, 0, 0, .05, .33, .07, { surf: "rubber" });
      cones.push(cone);
    }
  }
  const wall = group(set, 0, 0, -8.8);
  box(wall, 0x120d1e, 0, 3.6, -.3, 15, 7.4, .3);
  const bars = [];
  for (let i = 0; i < 15; i++) {
    const bar = group(wall, -4.6 + i * .657, .4, 0);
    glow(bar, [pink, violet, 0x3f7bff, teal][i % 4], 0, .5, 0, .46, 1, .06, 2);
    bars.push(bar);
  }
  sign(wall, 0, 6, .06, 6.6, 1.3, ["CART RAVE"], { bg: "#180f2a", fg: "#ff5bd0", border: false, lit: 2 });
  const beams = [];
  for (let i = 0; i < 6; i++) {
    const beam = group(set, -5 + i * 2, 7.4, -6.6);
    shaft(beam, [pink, teal, violet][i % 3], 0, -3.9, 0, .9, 7.8, .2);
    box(beam, ink, 0, .1, 0, .4, .4, .4, { r: .06 });
    beams.push(beam);
  }
  return { set, cones, bars, beams };
}

/** The truck on its way, side on, with the town sliding past behind it. */
function street(root, kit, { dawn = 0 } = {}) {
  const { group, box, disk, glow, sign, ball, shaft } = kit;
  const set = group(root);
  kit.box(set, 0x4a465e, 0, -.13, 0, 70, .25, 20, { surf: "asphalt" });
  const town = city(set, kit, { z: -17, dawn, wide: 70 });
  const lamps = group(set);
  for (let i = -10; i <= 10; i++) {
    box(lamps, 0xf0e4c6, i * 2.2, .004, 2.3, 1.2, .012, .12);
    if (i % 3) continue;
    box(lamps, 0x2b2540, i * 2.2, 2.6, -3.1, .13, 5.2, .13, { surf: "steel" });
    box(lamps, 0x2b2540, i * 2.2 + .5, 5.16, -3, 1.1, .1, .16, { surf: "steel" });
    glow(lamps, 0xffc27a, i * 2.2 + .86, 5.08, -3, .5, .07, .22, 8);
    shaft(lamps, 0xffa64d, i * 2.2 + .86, 2.5, -3, 1.5, 5, .13);
  }
  box(set, 0x69627f, 0, .09, -3.4, 70, .22, 2.6, { surf: "concrete" });
  const depot = group(set, -9.6, 0, -1.2);
  if (dawn) {
    box(depot, 0x453b5c, 0, 3.2, -1.4, 8, 6.4, 5, { surf: "concrete" });
    sign(depot, 1.5, 4.3, 1.13, 4.2, .84, ["RECEIVING"], { bg: "#20183a", fg: "#ffe3a0", lit: 1.3 });
    glow(depot, amber, 1.5, 3.7, 1.16, 4.2, .07, .05, 3);
  }
  const truck = group(set);
  box(truck, ink, 0, .7, 0, 5.92, .38, 1.82, { r: .08, surf: "steel" });
  box(truck, 0xe3c290, -.91, 1.98, 0, 4.27, 2.39, 2.11, { r: .12 });
  for (let i = 0; i < 9; i++) box(truck, 0xcaa877, -2.85 + i * .485, 3.02, 1.062, .06, .2, .02);
  box(truck, ink, -.91, 1.0, 1.067, 4.22, .2, .07);
  glow(truck, amber, -.91, 1.0, 1.11, 4.22, .05, .026, 2.6);
  sign(truck, -.91, 2.12, 1.067, 3.78, 1.42, ["CART CLASH", ["CHAMPIONSHIP TRANSPORT", "#ffd35a", .46]], { bg: "#3a1846", fg: "#fff0c4" });
  box(truck, 0x5a2a7a, 2.08, 1.66, 0, 1.63, 2.08, 1.89, { r: .18 });
  box(truck, 0x4d2369, 2.64, 1.08, 0, 1.19, .93, 1.91, { r: .17 });
  box(truck, ink, 2.09, 2.022, 0, 1.37, .88, 1.93, { r: .07, surf: "steel" });
  glow(truck, 0x89b6d6, 2.13, 2.05, .967, 1.105, .61, .02, .5);
  box(truck, 0x5278aa, 2.8, 2.05, 0, .041, .61, 1.66, { surf: "steel" });
  for (const z of [-.7, .7]) glow(truck, 0xfff0c9, 3.24, 1.04, z, .06, .22, .32, 9);
  glow(truck, red, -3.09, .88, .8, .05, .2, .26, 5);
  box(truck, steel, 3.18, .62, 0, .49, .22, 2, { r: .05, surf: "steel" });
  for (let i = 0; i < 4; i++) glow(truck, amber, -2.6 + i * 1.12, 3.19, 1.03, .16, .06, .05, 4);
  const throwLight = shaft(truck, 0xffe3a6, 6.4, .8, 0, 1.6, 6.4, .2, [0, 0, Math.PI / 2 + .06]);
  throwLight.name = "Headlights";
  const wheels = [];
  for (const x of [-2.28, -1.14, 2.26]) {
    const hub = group(truck, x, .52, 0);
    wheels.push(hub);
    disk(hub, ink, 0, 0, 0, .52, 2.03, { surf: "rubber" });
    disk(hub, steel, 0, 0, 1.041, .32, .059, { surf: "steel" });
    disk(hub, ink, 0, 0, 1.081, .166, .041);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * 2 * i / 5;
      disk(hub, cream, Math.sin(a) * .23, Math.cos(a) * .23, 1.08, .035, .02, { surf: "steel" });
    }
  }
  ball(truck, amber, 2.08, 2.8, 0, .12, { glow: 5 });
  return { set, truck, wheels, lamps, town, depot };
}

/** The box, its packing and the registration arch. */
function delivery(root, kit) {
  const { group, box, sign, glow, bake } = kit;
  const carton3 = group(root, 0, 0, -1.85);
  const side = 1.3, height = 2.55;
  box(carton3, 0x8a5b34, 0, height / 2, -side, side * 2, height, .05, { surf: "card" });
  const flaps = [];
  for (const s of [-1, 1]) {
    const flap = group(carton3, s * side, 0, 0);
    box(flap, 0xa8713f, 0, height / 2, 0, .05, height, side * 2, { surf: "card" });
    flaps.push(flap);
  }
  const lid = group(carton3, 0, height, -side);
  box(lid, 0xb67d47, 0, .02, side, side * 2, .04, side * 2, { surf: "card" });
  const front = group(carton3, 0, 0, side);
  box(front, kraft, 0, height / 2, 0, side * 2, height, .04, { surf: "card" });
  box(front, 0xdfb277, 0, height / 2, .024, .28, height, .012, { surf: "card" });
  sign(front, 0, 1.4, .042, 2.1, 1.02, [["CONTENTS: SHOPPING CART", "#2b1a22", .8], "QUANTITY: 1", ["ASSEMBLY REQUIRED", "#b3202c", .8]], { bg: "#ffe9bd" });
  for (let i = 0; i < 22; i++) box(front, ink, .5 + i * .027, .42, .03, .007 + (i % 3) * .006, .3, .009);
  const film = new T.Mesh(new T.PlaneGeometry(1.42, .52, 12, 3), new T.MeshPhysicalMaterial({
    color: 0xdff1ff, transparent: true, opacity: .5, roughness: .16, metalness: .1, clearcoat: 1, side: T.DoubleSide, depthWrite: false,
  }));
  root.add(film);
  const arch = group(root, 0, 0, .08);
  sign(arch, 0, 3.5, 0, 5.7, .68, ["EMPLOYEE ORIENTATION"], { lit: 1.05 });
  const approved = group(arch);
  sign(approved, 0, 2.86, .01, 4.8, .5, ["CHAMPIONSHIP  REGISTERED"], { bg: "#46f5d3", fg: "#0d2a2c", lit: 1.7 });
  for (const s of [-1, 1]) {
    box(arch, amber, s * 2.75, 1.75, 0, .18, 3.5, .18, { surf: "paint" });
    box(arch, ink, s * 2.75, .25, 0, .73, .5, .6, { r: .04, surf: "rubber" });
    glow(arch, teal, s * 2.64, 1.6, .02, .03, 2.7, .08, 2.6);
  }
  bake(arch);
  bake(carton3);
  const colors = [amber, teal, pink, cream];
  const confetti = new T.InstancedMesh(new T.PlaneGeometry(.075, .13), new T.MeshBasicMaterial({ side: T.DoubleSide }), 170);
  const tint = new T.Color();
  for (let i = 0; i < confetti.count; i++) confetti.setColorAt(i, tint.setHex(colors[i % 4]).multiplyScalar(1.4));
  confetti.frustumCulled = false;
  root.add(confetti);
  return { carton: carton3, front, flaps, lid, film, arch, approved, confetti };
}

/** One banana and one classified folder. */
function exhibits(root, kit) {
  const { group, box, sign, disk, tube, bake } = kit;
  const fruit = group(root);
  const body = group(fruit);
  tube(body, 0xffcb12, .105, [[-.48, .19, 0], [-.24, .044, 0], [.12, 0, 0], [.37, .095, 0], [.48, .23, 0]], { surf: "paint" });
  disk(body, 0x6a3f16, .52, .29, 0, .046, .192, { rot: [0, 0, -.55], sides: 8 });
  disk(body, 0x4d2e12, -.532, .22, 0, .046, .091, { rot: [0, 0, .9], sides: 8 });
  sign(body, -.05, .02, .108, .2, .1, ["4011"], { bg: "#fffdf2", fg: "#c4202c", border: false });
  bake(fruit);
  const folder = group(root);
  box(folder, 0xc98f4e, 0, 0, 0, 1.8, .045, 1.16, { surf: "card", r: .02 });
  box(folder, 0xc98f4e, -.56, 0, -.62, .62, .04, .2, { surf: "card", r: .02 });
  box(folder, 0xf6efdc, .03, .03, .02, 1.7, .02, 1.05, { surf: "card" });
  sign(folder, 0, .046, -.1, 1.62, .56, ["OPERATION", "CART RECOVERY"], { bg: "#ffeec4", rot: flat });
  sign(folder, .3, .052, .36, .98, .24, ["CLASSIFIED"], { bg: "#ffe9b0", fg: "#c01c26", rot: [-Math.PI / 2, 0, .09] });
  bake(folder);
  return { fruit, folder };
}

/** A nested train of returned carts for the end of a long shift. */
function cartTrain(root, kit, count = 6) {
  const { group, box, disk, bake } = kit;
  const train = group(root);
  for (let i = 0; i < count; i++) {
    const c = group(train, -1.5 - i * .52, 0, 0);
    for (const y of [.62, .82, 1.02, 1.22]) {
      for (const s of [-1, 1]) box(c, 0xc3c8d8, 0, y, s * .46, 1.15, .026, .026, { surf: "steel" });
      box(c, 0xc3c8d8, .57, y, 0, .026, .026, .92, { surf: "steel" });
    }
    for (let j = 0; j < 7; j++) for (const s of [-1, 1]) box(c, 0xaab0c4, -.54 + j * .18, .92, s * .46, .018, .64, .018, { surf: "steel" });
    for (let j = 0; j < 5; j++) box(c, 0xaab0c4, .57, .92, -.36 + j * .18, .018, .64, .018, { surf: "steel" });
    box(c, red, -.62, 1.3, 0, .07, .07, 1.02);
    box(c, 0x9aa0b6, 0, .28, 0, 1.1, .05, .7, { surf: "steel" });
    for (const x of [-.45, .45]) for (const s of [-1, 1]) disk(c, ink, x, .13, s * .36, .13, .07, { surf: "rubber" });
  }
  bake(train);
  return train;
}

/**
 * @param {string} scene
 * @param {{levelId?:string, matchIndex?:number, losses?:number, phase?:number}} context
 */
export function createCupDock(scene, { levelId, matchIndex, losses = 0 } = {}) {
  const root = new T.Group();
  const kit = createSetKit();
  /** @type {any} */
  const sets = {};
  const closing = scene === "loss" && losses >= 10;
  if (scene === "opening") {
    sets.street = street(root, kit, { dawn: 1 });
    sets.dock = dock(root, kit, { dawn: 1, truckInBay: true });
  } else if (scene === "identity") sets.dock = dock(root, kit, { board: true });
  else if (scene === "travel" && levelId === "classicRecord") {
    sets.hold = hold(root, kit);
    sets.street = street(root, kit);
    sets.rave = rave(root, kit);
  } else if (scene === "travel" && levelId === "rooftop") {
    sets.lift = lift(root, kit);
    sets.roof = rooftop(root, kit);
  } else {
    sets.aisle = aisle(root, kit, {
      closing, blueLight: scene === "travel" && matchIndex === 1,
      shutterZ: scene === "loss" ? -.9 : scene === "travel" ? -7.2 : -6,
    });
  }
  kit.bake(root);
  const pusher = attendant(root, kit);
  const props = scene === "opening" ? delivery(root, kit) : null;
  const evidence = scene === "victory" || scene === "gary" || scene === "loss" || (scene === "travel" && matchIndex === 4) ? exhibits(root, kit) : null;
  const train = closing ? cartTrain(root, kit) : null;
  return {
    root, sets, pusher, props, evidence, train,
    repaint: kit.repaintSigns,
    show(name) { for (const key in sets) sets[key].set.visible = key === name; },
    dispose() { disposeSet(root); },
  };
}
