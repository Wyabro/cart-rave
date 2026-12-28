import * as THREE from "three";

const { smoothstep, clamp } = THREE.MathUtils;
const GRAVITY = 10.8;
const STEP = .2;
const LIFE = 2.8;
const COLUMNS = 28;
const ROWS = 8;
const DROPS = 144;
export const SPRAY_CAPACITY = 8 * DROPS;

// Find a local maximum of the actual displaced ocean just outside each pile.
// Sample on the ocean clock, not render ticks. This also reconstructs a break
// after a clock correction, a quality change or a long gap between frames.
function findBreak(pile, ocean, tick) {
  const r = ocean.pileRadius + .85;
  const x = pile.x * r, z = pile.z * r;
  const lift = ocean.lift;
  let next = lift(x, z, (tick + 1) * STEP), h = lift(x, z, tick * STEP);
  for (let i = tick; i >= tick - LIFE / STEP; i--) {
    const t = i * STEP;
    const prev = lift(x, z, t - STEP);
    if (h > .11 && h >= next && h > prev) {
      const rise = h - lift(x, z, t - .65);
      if (rise > .06) {
        const phase = t * 3.73 + pile.z * 23;
        pile.start = t;
        pile.energy = clamp(h * 1.26 + rise * 1.65, .18, 1);
        pile.height = h;
        pile.phase = phase;
        pile.bias = Math.sin(phase) * .44;
        return;
      }
    }
    next = h;
    h = prev;
  }
  pile.start = -Infinity;
}

// Turbulent, translucent film. The narrow channels stretch vertically with
// the mesh during run-up, then fold out over the water as the lip falls.
function lace() {
  const data = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i++) {
    const x = i % 128, y = i >> 7;
    const a = x + 2.7 * Math.sin(y * .13 + Math.sin(x * .17));
    const b = y + 4 * Math.cos(a * .21 + y * .18);
    const f = Math.sin(a * .5 + b * .08) + .74 * Math.sin(a * 1.37 - b * .41)
      + .64 * Math.cos(a * .8 + b * .74) + .53 * Math.sin(a * 2.53 + b * .18);
    const filaments = smoothstep(f, -.9, .8);
    const shade = 110 + 145 * filaments;
    data[i*4] = data[i*4+1] = data[i*4+2] = shade;
    data[i*4+3] = 255 * (.13 + .87 * filaments);
  }
  const map = new THREE.DataTexture(data, 128, 128);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function sheetBatch(root) {
  const count = 8 * (COLUMNS + 1) * (ROWS + 1);
  const geometry = new THREE.BufferGeometry();
  const attr = (name, size) => {
    const buffer = new THREE.BufferAttribute(new Float32Array(count * size), size);
    geometry.setAttribute(name, buffer.setUsage(THREE.DynamicDrawUsage));
    return buffer;
  };
  const position = attr("position", 3), color = attr("color", 4), uv = attr("uv", 2);
  const index = [];
  for (let i = 0; i < count; i++) {
    if (i % (COLUMNS + 1) === COLUMNS || Math.floor(i / (COLUMNS + 1)) % (ROWS + 1) === ROWS) continue;
    const j = i + COLUMNS + 1;
    index.push(i, i+1, j, j, i+1, j+1);
  }
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({
    map: lace(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexColors: true, forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "sundialRunup";
  mesh.frustumCulled = false;
  mesh.renderOrder = 29;
  root.add(mesh);
  return { geometry, position, color, uv };
}

// Outer three rows are a wake following the moving sea. The rest curl up
// from the same seam, following the pile's chamfered waterline collar.
function runup(batch, first, ocean, pile, age, sun, t) {
  const { position, color, uv } = batch;
  const { x, z, phase, energy, bias } = pile;
  const cx = x * ocean.pileRadius, cz = z * ocean.pileRadius;
  for (let col = 0; col <= COLUMNS; col++) {
    const u = col * 2 / COLUMNS - 1;
    const theta = u * (1.22 + .55 * energy) + bias;
    const nx = x * Math.cos(theta) + z * Math.sin(theta);
    const nz = z * Math.cos(theta) - x * Math.sin(theta);
    const local = age - .17 * Math.abs(u - bias);
    const lobe = .78 + .16 * Math.sin(u * 10 + phase) + .10 * Math.cos(u * 27 - phase);
    const speed = (4.2 + 5.9 * energy) * lobe * (1 - .48 * u * u);
    const h = Math.max(0, local * (speed - .5 * GRAVITY * local));
    const edge = smoothstep(local, 0, .19) * (1 - smoothstep(Math.abs(u), .6, 1));
    // The collar flares from 0.8 to 1.14 m above the waterline. Follow
    // its wider chamfers so the fan does not cut through a steel corner.
    const collar = 1.17 + .14 * Math.sin(2 * theta) ** 2;
    let surface;
    for (let row = 0; row <= ROWS; row++) {
      const v = (row - 3) / (ROWS - 3);
      const foam = Math.max(0, -v / .6), lip = Math.max(0, v);
      const radius = collar + foam * (.25 + age * (1.2 + energy) * lobe)
        + lip * (.19 + local * (.91 + bias)) + lip * lip * .68 * lobe;
      const wx = cx + nx * radius, wz = cz + nz * radius;
      if (row <= 3) surface = ocean.waterY + ocean.lift(wx, wz, t);
      const y = surface + .075 + h * lip;
      const shine = .52 + .48 * sun + lip * .64;
      const alpha = row < 3
        ? .70 * (1 - foam) * (1 - smoothstep(age, .64, LIFE))
        : .72 * (1 - smoothstep(local, .25, 1.28)) * (1 - smoothstep(lip, .32, 1));
      const i = first + row * (COLUMNS + 1) + col;
      position.setXYZ(i, wx, y, wz);
      uv.setXY(i, u * .62 + phase * .1, v - age * .69);
      color.setXYZW(i, shine, shine * .83, shine * .72, edge * alpha);
    }
  }
}

function spray(batch, drops, step, ocean, pile, age, sun, camera) {
  const { x, z, energy, phase, bias } = pile;
  const { right, up } = batch;
  for (let i = 0; i < DROPS; i += step) {
    const p = drops[i], u = age - p.delay;
    if (u <= 0) continue;
    const theta = bias + p.angle * (.84 + .5 * energy);
    const nx = x * Math.cos(theta) + z * Math.sin(theta);
    const nz = z * Math.cos(theta) - x * Math.sin(theta);
    const speed = (6.8 + energy * 6.9) * p.speed
      * (.89 + .12 * Math.sin(phase + p.angle * 10) - .12 * p.angle ** 2);
    const life = 2 * speed / GRAVITY;
    if (u >= life) continue;
    const drift = p.mist ? 1.05 : .32;
    const vx = nx * p.out + .84 * drift, vz = nz * p.out - .54 * drift;
    const wx = x * ocean.pileRadius + nx * 1.23 + vx * u;
    const wz = z * ocean.pileRadius + nz * 1.23 + vz * u;
    const y = ocean.waterY + pile.height + u * (speed - .5 * GRAVITY * u);
    const distanceSq = (wx-camera.x)**2 + (y-camera.y)**2 + (wz-camera.z)**2;
    const f = u / life;
    const alpha = smoothstep(distanceSq, .8, 6) * smoothstep(u, .03, .22)
      * (1 - smoothstep(f, .51, .96));
    const vy = speed - GRAVITY * u;
    const dx = vx*right.x + vy*right.y + vz*right.z;
    const dy = vx*up.x + vy*up.y + vz*up.z;
    const size = p.mist ? .26 + .72 * f : p.size * (1 - .44 * f);
    const stretch = 1 + Math.sqrt(dx*dx + dy*dy) * (p.mist ? .07 : .21);
    const glint = (1.14 + sun * 1.54 + p.glint * .94) * (.57 + .43 * smoothstep(y, -5, -.5));
    batch.put(wx, y, wz, size, size * stretch, Math.atan2(-dx,dy),
      alpha * (p.mist ? .075 : .98), glint, glint * .84, glint * .71, p.mist);
  }
}

export function createBreakers(root, water, rand) {
  const sheet = sheetBatch(root);
  const piles = Array.from({ length: 8 }, (_, i) => {
    const angle = (i + .5) * Math.PI / 4;
    return { x: Math.sin(angle), z: Math.cos(angle), start: -Infinity };
  });
  const drops = Array.from({ length: DROPS }, (_, i) => ({
    mist: i < 16, delay: .035 + .28 * rand(), angle: rand() * 2 - 1,
    speed: .68 + .35 * rand(), out: 1.28 + rand() * 2.2,
    size: .053 + rand() ** 2 * .10, glint: rand(),
  }));
  let lastTick, ocean;
  return (camera, density) => {
    const { geometry, position, color, uv } = sheet;
    geometry.setDrawRange(0, 0);
    if (!density) return;
    ocean ??= root.parent?.getObjectByName("sundialOcean")?.userData;
    if (!ocean) return;
    const t = ocean.time();
    const tick = Math.floor((t + .13) / STEP);
    let count = 0;
    for (const pile of piles) {
      if (tick !== lastTick) findBreak(pile, ocean, tick);
      const age = t - pile.start + .13;
      if (age < 0 || age >= LIFE) continue;
      const sun = .5 + .5 * (pile.x * ocean.sunDir.x + pile.z * ocean.sunDir.z);
      runup(sheet, count * (COLUMNS + 1) * (ROWS + 1), ocean, pile, age, sun, t);
      const distance = Math.hypot(pile.x * ocean.pileRadius - camera.position.x,
        pile.z * ocean.pileRadius - camera.position.z);
      spray(water, drops, distance > 46 ? density * 2 : density, ocean, pile, age, sun, camera.position);
      count++;
    }
    lastTick = tick;
    geometry.setDrawRange(0, count * COLUMNS * ROWS * 6);
    if (count) position.needsUpdate = color.needsUpdate = uv.needsUpdate = true;
  };
}
