/**
 * kit.mjs — The one toolbox every basket is built from.
 *
 * House style: chunky vinyl toys with rounded edges, one set of paints, plum
 * shadows painted into the corners, and the same glossy-eyed face. Every prop
 * samples the same three palette strips, so a whole basket is one material.
 *
 * Props are modelled facing +Z with their feet at y = 0, in cart model units.
 */
import { deflateSync } from "node:zlib";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const TAU = Math.PI * 2;

/** name: [hex, metal, roughness, self-light]. Self-light 1 is a lamp. */
const PAINT = {
  ink: ["#1d1838", 0, .3, .21],
  cream: ["#fff4e2", 0, .42, .25],
  white: ["#ffffff", 0, .36, .29],
  pink: ["#ff5fa8", 0, .4, .29],
  blush: ["#ff9ec6", 0, .45, .29],
  hot: ["#f5246f", 0, .38, .29],
  red: ["#f5333b", 0, .38, .29],
  orange: ["#ff7a1c", 0, .4, .29],
  peach: ["#ffbe85", 0, .45, .27],
  yellow: ["#ffcf1f", 0, .4, .29],
  butter: ["#ffe98a", 0, .45, .27],
  lime: ["#8fdc26", 0, .42, .29],
  green: ["#23b455", 0, .42, .29],
  forest: ["#10734a", 0, .48, .29],
  mint: ["#74e6bf", 0, .42, .27],
  aqua: ["#1fcbe4", 0, .38, .29],
  sky: ["#8ad4ff", 0, .38, .27],
  blue: ["#1f66f5", 0, .38, .34],
  navy: ["#28338f", 0, .4, .34],
  purple: ["#7d4dfa", 0, .4, .34],
  lilac: ["#c3a0ff", 0, .42, .27],
  brown: ["#a85a2a", 0, .5, .29],
  choc: ["#5e2d1d", 0, .42, .29],
  tan: ["#e8a355", 0, .5, .27],
  sand: ["#ffc777", 0, .6, .25],
  clay: ["#e2592f", 0, .55, .29],
  grey: ["#8b93b8", 0, .45, .27],
  slate: ["#3d4270", 0, .45, .34],
  silver: ["#dde5f7", .55, .26, .25],
  gold: ["#ffc021", .5, .28, .42],
  // Neon body paint for the ravers.
  neonPink: ["#ff2bd6", 0, .4, .4],
  neonBlue: ["#22e6ff", 0, .4, .4],
  neonGreen: ["#2bff7a", 0, .4, .4],
  neonYellow: ["#ffe53d", 0, .4, .4],
  neonOrange: ["#ff7a1a", 0, .4, .4],
  // Lamps.
  glowPink: ["#ff0a96", 0, .5, 1],
  glowBlue: ["#00b4ff", 0, .5, 1],
  glowGreen: ["#0cff3c", 0, .5, 1],
  glowYellow: ["#ffb800", 0, .5, 1],
  glowOrange: ["#ff4a00", 0, .5, 1],
  glowWhite: ["#fff3d6", 0, .5, 1],
  glowPurple: ["#7a1cff", 0, .5, 1],
};
const NAMES = Object.keys(PAINT);
const GLOW_STRENGTH = 1.6;

const toLinear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const toSrgb = c => Math.round(255 * Math.min(1, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055));
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

function png(pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = ~0;
    for (const byte of body) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(~crc >>> 0, body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels.length);
  header.writeUInt32BE(1, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, ...pixels.flat()]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const PALETTE_IMAGES = [
  png(NAMES.map(n => channels(PAINT[n][0]).map(c => PAINT[n][3] === 1 ? c >> 1 : c))),
  png(NAMES.map(n => channels(PAINT[n][0]).map(c => toSrgb(toLinear(c / 255) * (PAINT[n][3] === 1 ? 1 : PAINT[n][3] / GLOW_STRENGTH))))),
  png(NAMES.map(n => [0, Math.round(PAINT[n][2] * 255), Math.round(PAINT[n][1] * 255)])),
];

// ---------------------------------------------------------------- shapes

export const box = (w, h, d, r = .012, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const ball = (r, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
/** Half a ball, the top one unless `up` is false. */
export const dome = (r, w, h, up = true) => new THREE.SphereGeometry(r, w, h, 0, TAU, up ? 0 : Math.PI / 2, Math.PI / 2);
export const pill = (r, length, seg = 12) => new THREE.CapsuleGeometry(r, length, 5, seg);
export const ring = (R, r, seg = 28, side = 10, arc = TAU) => new THREE.TorusGeometry(R, r, side, seg, arc);

/** Spin a profile of [radius, y] points. Corners are rounded by `soft`. */
export function lathe(points, soft = .008, seg = 24) {
  const out = [];
  points.forEach(([x, y], i) => {
    const a = points[i - 1], b = points[i + 1];
    if (!a || !b || !soft) return out.push(new THREE.Vector2(x, y));
    const here = new THREE.Vector2(x, y);
    const back = new THREE.Vector2(...a).sub(here), on = new THREE.Vector2(...b).sub(here);
    const cut = Math.min(soft, back.length() / 2.1, on.length() / 2.1);
    const p = here.clone().addScaledVector(back.normalize(), cut), q = here.clone().addScaledVector(on.normalize(), cut);
    for (let k = 0; k <= 3; k++) {
      const t = k / 3;
      out.push(new THREE.Vector2(
        (1 - t) ** 2 * p.x + 2 * t * (1 - t) * x + t * t * q.x,
        (1 - t) ** 2 * p.y + 2 * t * (1 - t) * y + t * t * q.y));
    }
  });
  return new THREE.LatheGeometry(out, seg);
}

/** A cylinder or cone standing on y = 0. */
export const drum = (bottom, top, h, soft = .008, seg = 24) => lathe([[0, 0], [bottom, 0], [top, h], [0, h]], soft, seg);

export function tube(points, r, seg = 20, side = 8, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
  const geo = new THREE.TubeGeometry(curve, seg, r, side, closed);
  return closed ? geo : merge([geo, ball(r, side, 6).translate(...points[0]), ball(r, side, 6).translate(...points.at(-1))]);
}

/** Extrude a flat outline along +Z, centered on z = 0, with a soft edge. */
export function slab(outline, depth, bevel = .006, curve = 8) {
  const shape = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map(p => new THREE.Vector2(...p)));
  const core = Math.max(.0005, depth - bevel * 2);
  return new THREE.ExtrudeGeometry(shape, {
    depth: core, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
    bevelSegments: 2, curveSegments: curve,
  }).translate(0, 0, -core / 2);
}

export const star = (R, r = R * .5, points = 5) => Array.from({ length: points * 2 }, (_, i) => {
  const a = i * Math.PI / points + Math.PI / 2, d = i % 2 ? r : R;
  return [Math.cos(a) * d, Math.sin(a) * d];
});

export function heart(s) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -s);
  shape.bezierCurveTo(-s * .4, -s * .5, -s, -s * .2, -s, s * .3);
  shape.bezierCurveTo(-s, s * .95, -s * .2, s * .95, 0, s * .4);
  shape.bezierCurveTo(s * .2, s * .95, s, s * .95, s, s * .3);
  shape.bezierCurveTo(s, -s * .2, s * .4, -s * .5, 0, -s);
  return shape;
}

function merge(parts) {
  const flat = parts.map(g => g.index ? g.toNonIndexed() : g);
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3]]) {
    const all = new Float32Array(flat.reduce((n, g) => n + g.attributes.position.count * size, 0));
    let at = 0;
    for (const g of flat) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  return out;
}

// Rounded lettering on a 2 x 4 grid. Each number pair is one stroke.
const GLYPHS = {
  A: "00-03 03-14 14-23 23-20 02-22", C: "24-04 04-00 00-20", E: "24-04 04-00 00-20 02-12", F: "24-04 04-00 02-12",
  H: "00-04 20-24 02-22", I: "10-14", K: "00-04 02-24 02-20", L: "04-00 00-20", M: "00-04 04-12 12-24 24-20",
  N: "00-04 04-20 20-24", O: "00-04 04-24 24-20 20-00", P: "00-04 04-24 24-22 22-02", R: "00-04 04-24 24-22 22-02 12-20",
  S: "24-04 04-02 02-22 22-20 20-00", T: "04-24 14-10", U: "04-00 00-20 20-24", W: "04-00 00-12 12-20 20-24",
  Y: "04-12 24-12 12-10", Z: "04-24 24-00 00-20", 7: "04-24 24-10", "!": "14-12 10-10",
};

/** Raised text centered on the origin. `h` is the letter height. */
export function letters(text, h, weight = .22, depth = .008) {
  const u = h / 4, wide = u * 1.4, r = h * weight / 2, step = 2 * wide + h * weight * 1.75;
  const parts = [];
  [...text].forEach((c, i) => {
    for (const stroke of GLYPHS[c].split(" ")) {
      const [a, b] = stroke.split("-").map(p => [+p[0] * wide, (+p[1] - 2) * u]);
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      const shape = new THREE.Shape();
      shape.absarc(0, 0, r, Math.PI / 2, Math.PI * 1.5);
      shape.absarc(len, 0, r, -Math.PI / 2, Math.PI / 2);
      parts.push(slab(shape, depth, 0, 4).rotateZ(Math.atan2(dy, dx)).translate(a[0] + i * step - ((text.length - 1) * step + 2 * wide) / 2, a[1], 0));
    }
  });
  return merge(parts);
}

// ---------------------------------------------------------------- props

export class Prop {
  constructor() {
    /** @type {Array<{geo: THREE.BufferGeometry, paint: number, alpha?: Function}>} */
    this.parts = [];
    this.stack = [new THREE.Matrix4()];
  }

  /** @param {THREE.BufferGeometry} geo @param {string} paint */
  add(geo, paint, at = [0, 0, 0], turn = [0, 0, 0], scale = 1) {
    const index = NAMES.indexOf(paint);
    if (index < 0) throw new Error("No paint called " + paint);
    const matrix = pose(at, turn, scale).premultiply(this.stack.at(-1));
    this.parts.push({ geo: merge([geo]).applyMatrix4(matrix), paint: index });
    return this;
  }

  /** Run `draw` inside a moved, turned or scaled space. */
  at(at, turn, scale, draw) {
    this.stack.push(this.stack.at(-1).clone().multiply(pose(at, turn, scale)));
    draw(this);
    this.stack.pop();
    return this;
  }

  /** Add the same thing on the left and the right. */
  pair(draw) { draw(this, 1); draw(this, -1); return this; }

  /**
   * The shared face. (x, y, z) is the point between the eyes on the surface.
   * `gap` is half the eye distance and `bend` pulls the sides back on round heads.
   */
  face([x, y, z], s = 1, { gap = .03, bend = 0, cheeks = "blush", mouth = "smile", eye = 1, ink = "ink" } = {}) {
    return this.at([x, y, z], [0, 0, 0], s, p => {
      p.pair((q, side) => {
        const turn = [0, side * bend * 1.2, 0];
        q.add(ball(.0125, 12, 8), ink, [side * gap, 0, -bend * gap], turn, [eye, eye * 1.22, .55]);
        q.add(ball(.0046, 6, 5), "white", [side * gap + .0035, .006 * eye, .0062 - bend * gap], [0, 0, 0], eye);
        q.add(ball(.0022, 5, 4), "white", [side * gap - .004, -.005 * eye, .0062 - bend * gap], [0, 0, 0], eye);
        if (cheeks) q.add(ball(.0105, 10, 6), cheeks, [side * (gap + .021), -.017, -.001 - bend * (gap + .021) * 1.35], turn, [1, .68, .35]);
      });
      if (mouth === "smile") p.add(ring(.0105, .0028, 10, 6, Math.PI), ink, [0, -.011, .002], [0, 0, Math.PI]);
      if (mouth === "open") {
        p.add(ball(.0115, 12, 8), ink, [0, -.021, 0], [0, 0, 0], [1, 1.05, .4]);
        p.add(ball(.0075, 10, 6), "hot", [0, -.026, .002], [0, 0, 0], [1, .7, .45]);
      }
    });
  }
}

/**
 * Cut a prop into chunks for a spill. `chunkOf([x, y, z])` names the chunk from each part's middle.
 * @returns {Prop[]}
 */
export function breakUp(prop, chunkOf) {
  const chunks = new Map(), middle = new THREE.Vector3();
  for (const part of prop.parts) {
    part.geo.computeBoundingBox();
    const key = chunkOf(part.geo.boundingBox.getCenter(middle).toArray());
    if (!chunks.has(key)) chunks.set(key, new Prop());
    chunks.get(key).parts.push(part);
  }
  return [...chunks.values()];
}

const pose = (at, turn, scale) => new THREE.Matrix4().compose(
  new THREE.Vector3(...at),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, "YXZ")),
  typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale));

/** Paint plum shade into creases and undersides. Rays walk a small voxel copy of the prop. */
function shade(position, normal) {
  const N = 44, bounds = new THREE.Box3().setFromArray(position), size = bounds.getSize(new THREE.Vector3());
  const cell = Math.max(size.x, size.y, size.z) / (N - 6), origin = bounds.min.clone().subScalar(cell * 3);
  const grid = new Uint8Array(N ** 3);
  const slot = (x, y, z) => {
    const i = (x - origin.x) / cell | 0, j = (y - origin.y) / cell | 0, k = (z - origin.z) / cell | 0;
    return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : i + N * (j + N * k);
  };
  for (let t = 0; t < position.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = position.subarray(t, t + 9);
    const steps = Math.min(80, Math.ceil(Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az)) / cell * 1.6) + 1);
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
      const u = i / steps, v = j / steps, w = 1 - u - v;
      const s = slot(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v);
      if (s >= 0) grid[s] = 1;
    }
  }
  const rays = Array.from({ length: 28 }, (_, i) => {
    const y = 1 - (i + .5) / 28 * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  const colors = new Uint8Array(position.length / 3 * 4), buried = new Uint8Array(position.length / 3), seen = new Map();
  for (let v = 0; v < position.length / 3; v++) {
    const [x, y, z] = position.subarray(v * 3), [nx, ny, nz] = normal.subarray(v * 3);
    const key = [x, y, z, nx, ny, nz].map(n => n.toFixed(4)).join();
    let light = seen.get(key);
    if (light === undefined) {
      light = {};
      let open = 0, total = 0;
      for (const [dx, dy, dz] of rays) {
        const facing = dx * nx + dy * ny + dz * nz;
        if (facing <= .15) continue;
        total += facing;
        let clear = 1;
        for (let s = 2.2; s < 12; s++) {
          const at = slot(x + nx * cell * .9 + dx * s * cell, y + ny * cell * .9 + dy * s * cell, z + nz * cell * .9 + dz * s * cell);
          if (at < 0) break;
          if (grid[at]) { clear = s / 14; break; }
        }
        open += facing * clear;
      }
      const height = (y - bounds.min.y) / (size.y || 1);
      light.buried = open / total < .03;
      light.level = (.42 + .58 * (open / total)) * (.8 + .2 * Math.min(1, height * 1.6)) * (.94 + .06 * ny);
      seen.set(key, light);
    }
    // Shade falls toward plum instead of grey.
    buried[v] = light.buried ? 1 : 0;
    const dark = 1 - Math.min(1, light.level);
    colors.set([1 - dark * .95, 1 - dark * 1.12, 1 - dark * .72, 1].map(c => Math.round(255 * Math.max(0, c))), v * 4);
  }
  return { colors, buried };
}

// ---------------------------------------------------------------- export

const quant = (n, max) => Math.max(-max, Math.min(max, Math.round(n * max)));

/** Weld identical corners, drop what no camera can see, thin the rest, then pack 24 bytes a vertex. */
function pack(prop) {
  const count = prop.parts.reduce((n, p) => n + p.geo.attributes.position.count, 0);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), paint = new Uint8Array(count);
  let at = 0;
  for (const { geo, paint: index } of prop.parts) {
    position.set(geo.attributes.position.array, at * 3);
    normal.set(geo.attributes.normal.array, at * 3);
    paint.fill(index, at, at + geo.attributes.position.count);
    at += geo.attributes.position.count;
  }
  const { colors: color, buried } = prop.colorAt ? { colors: new Uint8Array(count * 4), buried: null } : shade(position, normal);
  if (prop.colorAt) for (let v = 0; v < count; v++) color.set(prop.colorAt(position.subarray(v * 3, v * 3 + 3)).map(c => Math.round(c * 255)), v * 4);
  const seen = new Map(), indices = [], rows = [];
  for (let v = 0; v < count; v++) {
    const row = Buffer.alloc(24);
    for (let k = 0; k < 3; k++) {
      row.writeFloatLE(position[v * 3 + k], k * 4);
      row.writeInt8(quant(normal[v * 3 + k], 127), 12 + k);
    }
    row.writeUInt16LE(Math.round((paint[v] + .5) / NAMES.length * 65535), 16);
    row.writeUInt16LE(32768, 18);
    row.set(color.subarray(v * 4, v * 4 + 4), 20);
    const key = row.toString("latin1");
    let index = seen.get(key);
    if (index === undefined) { index = rows.length; seen.set(key, index); rows.push(row); }
    indices.push(index);
  }
  let solid = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    if (a === b || b === c || a === c) continue;
    if (buried?.[i] && buried[i + 1] && buried[i + 2]) continue;
    if (prop.hidden) {
      const corner = (from, k) => new THREE.Vector3().fromArray(from, (i + k) * 3);
      const middle = corner(position, 0).add(corner(position, 1)).add(corner(position, 2)).divideScalar(3);
      if ([0, 1, 2].every(k => prop.hidden(middle, corner(normal, k)))) continue;
    }
    solid.push(a, b, c);
  }
  if (!prop.colorAt) {
    const spots = new Float32Array(rows.length * 3), facing = new Float32Array(rows.length * 3);
    rows.forEach((row, v) => { for (let k = 0; k < 3; k++) { spots[v * 3 + k] = row.readFloatLE(k * 4); facing[v * 3 + k] = row.readInt8(12 + k) / 127; } });
    const goal = Math.floor(solid.length * (prop.hidden ? .2 : .42) / 3) * 3;
    solid = [...MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(solid), spots, 3, facing, 3, [.25, .25, .25], null, goal, prop.hidden ? .006 : .0035)[0]];
  }
  // Repack only the corners still in use, in the order that compresses best.
  const order = Uint32Array.from(solid), [remap, unique] = MeshoptEncoder.reorderMesh(order, true, true);
  const used = new Array(unique);
  remap.forEach((to, from) => { if (to !== 0xffffffff) used[to] = rows[from]; });
  const box3 = new THREE.Box3().setFromArray(position);
  return { rows: used, indices: order, min: box3.min.toArray().map(Math.fround), max: box3.max.toArray().map(Math.fround) };
}

/**
 * Write a GLB.
 * @param {string} name
 * @param {Array<any>} nodes `{ name, prop?, at, turn, scale, move?, step?, children? }`.
 *   `move(t)` returns offsets for t in 0..1. Nodes that share a prop share a mesh.
 * @param {{ loop?: number, clip?: string }} options
 */
export function writeGlb(name, nodes, { loop = 0, clip = "Idle" } = {}) {
  const gltf = {
    asset: { version: "2.0", generator: "Cart Clash basket kit" },
    extensionsUsed: ["KHR_materials_emissive_strength", "KHR_mesh_quantization", "EXT_meshopt_compression"],
    extensionsRequired: ["KHR_mesh_quantization", "EXT_meshopt_compression"],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, children: [] }], meshes: [],
    materials: [{
      name: "basket-toy", emissiveFactor: [1, 1, 1], emissiveTexture: { index: 1 },
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 } },
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: GLOW_STRENGTH } },
    }],
    textures: [0, 1, 2].map(source => ({ source, sampler: 0 })),
    samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
    images: [], accessors: [], bufferViews: [], buffers: [],
  };
  const chunks = [];
  let length = 0;
  const view = (data, extra = {}) => {
    const pad = Buffer.concat([data, Buffer.alloc(-data.length & 3)]);
    gltf.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.length, ...extra });
    chunks.push(pad);
    length += pad.length;
    return gltf.bufferViews.length - 1;
  };
  // The spec wants a second, imaginary buffer that describes the unpacked size.
  let unpacked = 0;
  const packed = (data, stride, count, mode, target) => {
    const bytes = Buffer.from(mode === "TRIANGLES" ? MeshoptEncoder.encodeIndexBuffer(data, count, stride) : MeshoptEncoder.encodeVertexBuffer(data, count, stride));
    const at = view(bytes);
    gltf.bufferViews[at] = {
      buffer: 1, byteOffset: unpacked, byteLength: count * stride, target, ...(mode === "TRIANGLES" ? {} : { byteStride: stride }),
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: gltf.bufferViews[at].byteOffset, byteLength: bytes.length, byteStride: stride, count, mode } },
    };
    unpacked += count * stride + 3 & ~3;
    return at;
  };
  const accessor = a => gltf.accessors.push(a) - 1;
  for (const image of PALETTE_IMAGES) gltf.images.push({ mimeType: "image/png", bufferView: view(image) });

  const meshes = new Map();
  let triangles = 0;
  const meshOf = (prop, meshName) => {
    if (meshes.has(prop)) return meshes.get(prop);
    const { rows, indices, min, max } = pack(prop);
    triangles += indices.length / 3;
    const v = packed(new Uint8Array(Buffer.concat(rows)), 24, rows.length, "ATTRIBUTES", 34962);
    const wide = rows.length > 65535;
    const at = (byteOffset, componentType, type, more = {}) => accessor({ bufferView: v, byteOffset, componentType, type, count: rows.length, ...more });
    let material = 0;
    if (prop.colorAt) {
      if (!gltf.extensionsUsed.includes("KHR_materials_unlit")) {
        gltf.extensionsUsed.push("KHR_materials_unlit");
        gltf.materials.push({ name: "basket-light", alphaMode: "BLEND", doubleSided: true, pbrMetallicRoughness: {}, extensions: { KHR_materials_unlit: {} } });
      }
      material = 1;
    }
    gltf.meshes.push({ name: meshName, primitives: [{
      material,
      attributes: {
        POSITION: at(0, 5126, "VEC3", { min, max }), NORMAL: at(12, 5120, "VEC3", { normalized: true }),
        TEXCOORD_0: at(16, 5123, "VEC2", { normalized: true }), COLOR_0: at(20, 5121, "VEC4", { normalized: true }),
      },
      indices: accessor({
        bufferView: packed(new Uint8Array((wide ? Uint32Array : Uint16Array).from(indices).buffer), wide ? 4 : 2, indices.length, "TRIANGLES", 34963),
        componentType: wide ? 5125 : 5123, type: "SCALAR", count: indices.length,
      }),
    }] });
    meshes.set(prop, gltf.meshes.length - 1);
    return gltf.meshes.length - 1;
  };

  const animation = { name: clip, channels: [], samplers: [] };
  const floats = (data, type) => {
    const array = Float32Array.from(data.flat());
    const flat = type === "SCALAR" ? { min: [Math.min(...array)], max: [Math.max(...array)] } : {};
    return accessor({ bufferView: view(Buffer.from(array.buffer)), componentType: 5126, type, count: data.length, ...flat });
  };
  const keys = Math.round(loop * 12);
  const times = loop ? floats(Array.from({ length: keys + 1 }, (_, i) => i / keys * loop), "SCALAR") : 0;

  const addNode = (node, parent) => {
    const { at = [0, 0, 0], turn = [0, 0, 0], scale = 1 } = node;
    const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, "YXZ"));
    const size = typeof scale === "number" ? [scale, scale, scale] : scale;
    const index = gltf.nodes.push({ name: node.name, translation: at, rotation: rest.toArray(), scale: size }) - 1;
    (gltf.nodes[parent].children ??= []).push(index);
    if (node.prop) gltf.nodes[index].mesh = meshOf(node.prop, node.name);
    if (node.move && loop) {
      const frames = Array.from({ length: keys + 1 }, (_, i) => node.move(i === keys && !node.step ? 1 : i / keys));
      let last = null;
      const tracks = {
        translation: ["VEC3", frames.map(f => at.map((n, k) => n + (f.at?.[k] ?? 0)))],
        rotation: ["VEC4", frames.map(f => {
          const q = rest.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(f.turn ?? [0, 0, 0]), "YXZ")));
          if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          last = q;
          return q.toArray();
        })],
        scale: ["VEC3", frames.map(f => size.map((n, k) => Math.max(.0001, n * (Array.isArray(f.scale) ? f.scale[k] : f.scale ?? 1))))],
      };
      for (const [path, [type, data]] of Object.entries(tracks)) {
        if (data.every(d => d.every((n, k) => Math.abs(n - data[0][k]) < 1e-6))) continue;
        animation.samplers.push({ input: times, output: floats(data, type), interpolation: node.step ? "STEP" : "LINEAR" });
        animation.channels.push({ sampler: animation.samplers.length - 1, target: { node: index, path } });
      }
    }
    for (const child of node.children ?? []) addNode(child, index);
  };
  for (const node of nodes) addNode(node, 0);
  if (animation.channels.length) gltf.animations = [animation];
  gltf.buffers.push({ byteLength: length }, { byteLength: unpacked, extensions: { EXT_meshopt_compression: { fallback: true } } });

  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]);
  const header = Buffer.alloc(20);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(length);
  bin.write("BIN\0", 4);
  return { glb: Buffer.concat([header, json, bin, ...chunks]), triangles };
}
