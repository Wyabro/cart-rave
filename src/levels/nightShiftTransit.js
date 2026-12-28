// Night Shift's non-playable street canyon and elevated line. All coordinates are in metres.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeRng, NIGHT_SHIFT_AVENUE_OFFSETS, STREET_GROUND_Y } from "./nightShiftCityPlan.js";

const ROAD_Y = -94;
const AVENUES = NIGHT_SHIFT_AVENUE_OFFSETS.filter(n => Math.abs(n) <= 159);
const BRIDGE_Y = -24;
const BRIDGE_Z = -105;
const END_PIER = 213;
const TRACK = 1.1;
const METRO_CARS = 6;

// Bake one quarter of a junction. The same mipmapped asphalt, kerbs, paint and lamp
// falloff work on both renderers. The last texels are a white swatch for the metalwork.
const TILE = 244;
const SIZE = 256;

function roadMap() {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  const random = makeRng(0x5a711);
  for (let j = 0; j < SIZE; j++) {
    const z = (j + 0.5) * 27 / TILE;
    const streak = random() - 0.5;
    for (let i = 0; i < SIZE; i++) {
      const x = (i + 0.5) * 27 / TILE;
      const across = Math.min(x, z);
      const along = Math.max(x, z);
      const pavement = across > 5.1;
      const grain = (random() - 0.5) * 13;
      const joint = pavement && (across % 1.6 < 0.12 || along % 2.25 < 0.12);
      const wheelTrack = Math.abs(Math.abs(across - 2.48) - 0.73) < 0.23;
      const base = (pavement ? joint ? 37 : 53 : wheelTrack ? 31 : 38) + grain;
      const zebra = along > 5.45 && along < 7.85 && across < 4.65 && across % 1.04 > 0.48;
      const white = zebra || (along > 8.4 && along < 8.74 && x < 4.6)
        || (along > 9 && Math.abs(across - 4.46) < 0.11);
      const yellow = along > 8.74 && across < 0.22 && (along < 13 || along % 6.8 < 3.9);
      const kerb = across > 5.1 && across < 5.42;
      const drain = across > 4.65 && across < 5.04 && along > 10 && along < 12;
      const paint = (white ? 87 : kerb ? 48 : drain ? -21 : 0) * (0.95 + grain * 0.022);
      // Narrow wet reflections lead away from the street lamps and shopfronts.
      const sodium = Math.exp(-((x - 3.8) ** 2 / 11 + (z - 14.2) ** 2 / 36)) * (0.93 + streak * 0.25);
      const blue = Math.exp(-((across - 5.5) ** 2 / 12 + (along - 26) ** 2 / 32));
      const shade = 1 - 0.53 * THREE.MathUtils.smoothstep(across, 6, 11);
      const p = (j * SIZE + i) * 4;
      pixels[p] = (base + paint + 103 * sodium + (yellow ? 148 : 0)) * shade;
      pixels[p + 1] = (base + 10 + paint + 61 * sodium + 18 * blue + (yellow ? 90 : 0)) * shade;
      pixels[p + 2] = (base + 27 + paint + 17 * sodium + 37 * blue + (yellow ? 5 : 0)) * shade;
      pixels[p + 3] = 255;
      if (i > TILE + 4 && j > TILE + 4) pixels.fill(255, p, p + 3);
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), SIZE, SIZE);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function createNightShiftRoads() {
  const parts = [];
  const tint = new THREE.Color();
  const colorize = (geometry, color, light = 1) => {
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    tint.setHex(color).multiplyScalar(light);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geometry);
  };
  const box = (x, y, z, w, h, d, color) => {
    const part = new THREE.BoxGeometry(w, h, d).translate(x, ROAD_Y + y, z);
    part.attributes.uv.array.fill(0.99);
    colorize(part, color);
  };
  // Meet halfway between avenues, including the shorter two blocks either side of the tower.
  const reach = (center, sign) => (center === 0 || center * sign === -51) ? 25.5 : 27;
  for (const x of NIGHT_SHIFT_AVENUE_OFFSETS) {
    for (const z of NIGHT_SHIFT_AVENUE_OFFSETS) {
      if (x === 0 && z === 0) continue;
      for (const dx of [-1, 1]) {
        for (const dz of [-1, 1]) {
          const w = reach(x, dx);
          const d = reach(z, dz);
          const slab = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
          const { uv, position } = slab.attributes;
          const swap = dx !== dz;
          for (let i = 0; i < 4; i++) {
            const u = (0.5 + dx * position.getX(i) / w) * TILE / SIZE;
            const v = (0.5 + dz * position.getZ(i) / d) * TILE / SIZE;
            uv.setXY(i, swap ? v : u, swap ? u : v);
          }
          slab.translate(x + dx * w / 2, ROAD_Y, z + dz * d / 2);
          colorize(slab, 0xffffff);

          // Continue the road through the distant blocks, fading into the sprawl disk.
          if (Math.max(Math.abs(x), Math.abs(z)) > 159) {
            for (let i = 0; i < 4; i++) {
              const radius = Math.max(Math.abs(position.getX(i)), Math.abs(position.getZ(i)));
              const fade = 1 - THREE.MathUtils.smoothstep(radius, 186, 402);
              slab.attributes.color.setXYZ(i, fade, fade, fade);
            }
            continue;
          }
          const px = x + dx * w / 27 * (swap ? 14.2 : 5.7);
          const pz = z + dz * d / 27 * (swap ? 5.7 : 14.2);
          if (Math.max(Math.abs(px), Math.abs(pz)) < 46) continue;
          const ax = swap ? 0 : dx;
          const az = swap ? dz : 0;
          box(px, 2.2, pz, 0.16, 4.4, 0.16, 0x343f55);
          box(px - ax * 0.77, 4.36, pz - az * 0.77, swap ? 0.18 : 1.7, 0.15, swap ? 1.7 : 0.18, 0x59667c);
          box(px - ax * 1.52, 4.23, pz - az * 1.52, swap ? 0.48 : 0.95, 0.24, swap ? 0.95 : 0.48, 0xffcf91);
        }
      }
    }
  }
  // The four central streets end in a T. Reuse a paved part of the tile around the
  // tower, with a recessed entrance canopy and a short line of bollards on each side.
  box(0, -0.54, 0, 92, 1.32, 92, 0x27344a);
  for (let side = 0; side < 4; side++) {
    const yaw = side * Math.PI / 2;
    const face = (x, y, z, w, h, d, color) => {
      box(x, y, z, w, h, d, color);
      parts[parts.length - 1].rotateY(yaw);
    };
    for (let i = 0; i < 8; i++) {
      const slab = new THREE.PlaneGeometry(10.25, 10).rotateX(-Math.PI / 2);
      const uv = slab.attributes.uv;
      for (let j = 0; j < 4; j++) {
        uv.setXY(j, (11 + 12 * uv.getX(j)) / 27 * TILE / SIZE, (7 + 10 * uv.getY(j)) / 27 * TILE / SIZE);
      }
      slab.translate(-30.875 + i * 10.25, ROAD_Y + 0.18, 41).rotateY(yaw);
      colorize(slab, 0xffffff, 2.55);
    }
    face(0, 0.24, 45.85, 91.65, 0.25, 0.3, 0x687789);
    face(0, 2.1, 36.58, 14.3, 3.92, 0.36, 0x1a2333);
    for (let door = -3; door <= 3; door++) {
      face(door * 2, 2.1, 36.81, 1.84, 3.37, 0.17, door % 3 === 0 ? 0x466586 : 0x9faec1);
      face(door * 2, 1.78, 36.92, 1.83, 0.18, 0.1, 0x233043);
    }
    face(0, 4.25, 39.3, 15, 0.58, 6.15, 0x374b64);
    for (const offset of [37, 38.4, 39.8, 41.2]) {
      face(0, 4.55, offset, 14.92, 0.12, 0.12, 0x536780);
    }
    face(0, 4.22, 42.4, 14.6, 0.17, 0.1, side % 2 ? 0x65dae5 : 0xff89c3);
    for (const end of [-1, 1]) {
      face(end * 6.84, 2.1, 41.9, 0.36, 4, 0.36, 0x718095);
      face(end * 13.5, 0.46, 44.4, 7.2, 0.76, 1.1, 0x43546a);
      for (const x of [1.25, 3.75, 6.25]) {
        face(end * x, 0.68, 44.7, 0.31, 1.05, 0.31, 0x2b3b52);
        face(end * x, 1.17, 44.7, 0.33, 0.15, 0.33, 0xffcc82);
      }
    }
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const material = new THREE.MeshBasicMaterial({ map: roadMap(), vertexColors: true, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "night-shift-street-roads";
  return mesh;
}

// Part of the existing skyline trim batch, including the rails and tie plates.
export function compileNightShiftViaduct() {
  const parts = [];
  const girder = (x, y, z, width, height, depth, color) => {
    parts.push({ x, y: BRIDGE_Y + y, z: BRIDGE_Z + z, yaw: 0, width, height, depth, color });
  };
  girder(0, 0.52, 0, 464, 0.64, 5.4, 0x48556b);
  girder(0, -0.26, 0, 464, 0.92, 4.96, 0x243447);
  girder(0, -0.81, 0, 464, 0.2, 5.3, 0x617389);
  for (const side of [-1, 1]) {
    girder(0, 1.01, side * 2.43, 464, 0.34, 0.48, 0x718296);
    girder(0, 0.37, side * 2.72, 464, 0.18, 0.12, 0x1c2a3b);
    for (const rail of [-0.65, 0.65]) {
      girder(0, 0.97, side * TRACK + rail, 464, 0.16, 0.13, 0xa5bacc);
    }
    for (let x = -228; x <= 228; x += 6) {
      girder(x, -0.25, side * 2.54, 0.24, 0.94, 0.16, 0x55667b);
      if (x % 18 === 0) {
        girder(x, 0.73, side * 2.73, 1.36, 0.19, 0.12, 0xffb561);
      }
    }
  }
  for (let x = -231; x <= 231; x += 1.5) girder(x, 0.88, 0, 0.34, 0.09, 4.32, 0x263142);
  const h = BRIDGE_Y - 0.9 - STREET_GROUND_Y;
  for (const x of [-END_PIER, ...AVENUES, END_PIER]) {
    // Narrow waist keeps both axes of the road junction clear of the cars below.
    girder(x, -0.9 - h / 2, 0, 2.14, h, 2.14, 0x35455b);
    girder(x, -1.44, 0, 5.4, 1.1, 5.65, 0x5d7087);
    girder(x, -2.48, 0, 3.65, 1, 3.86, 0x38465a);
    girder(x, -3.17, 0, 2.66, 0.4, 2.75, 0x8394a4);
  }
  return parts;
}

// One instanced strip per vehicle adds twin pools on the asphalt. A single baked
// footprint carries warm dipped beams ahead and a shorter red reflection behind.
function makeHeadlights(count) {
  const data = new Uint8Array(64 * 128 * 4);
  for (let j = 0; j < 128; j++) {
    const y = j * 15 / 128 - 5;
    for (let i = 0; i < 64; i++) {
      const x = Math.abs((i + 0.5) * 6 / 64 - 3) - 0.64;
      const beam = Math.exp(-(x ** 2) / (0.14 + Math.max(y - 2, 0) * 0.32)
        - ((y - 2.1) / (y > 2 ? 3.25 : 0.52)) ** 2);
      const tail = Math.exp(-(x ** 2) / 0.24 - ((y + 2) / 1.15) ** 2);
      const k = (j * 64 + i) * 4;
      data[k] = 67 * beam + 79 * tail;
      data[k + 1] = 65 * beam + 4 * tail;
      data[k + 2] = 58 * beam + 9 * tail;
      data[k + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, 64, 128);
  map.needsUpdate = true;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  });
  const geometry = new THREE.PlaneGeometry(6, 15).rotateX(-Math.PI / 2).translate(0, 0, -2.5);
  const lamps = new THREE.InstancedMesh(geometry, material, count);
  lamps.name = "night-shift-headlight-pools";
  lamps.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, ROAD_Y, 0), 270);
  lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return lamps;
}

// Local coordinates are forward, height, and across. Shear the two windscreens
// into the roof so they catch a strip of reflected sky in the steep view down.
function streetCar(part, paint, wagon, taxi) {
  const back = wagon ? -1.34 : -0.95;
  part(0, 0.35, 0, 4.05, 0.56, 1.78, 0x111725);
  part(0, 0.74, 0, 4.32, 0.61, 1.92, paint);
  part(-0.18, 1.22, 0, 1.88, 0.5, 1.69, 0x1a273c);
  part(0.85, 1.25, 0, 0.66, 0.47, 1.64, 0x50799a, -0.63);
  part(back, 1.25, 0, 0.91, 0.47, 1.64, 0x344d65, wagon ? 0.12 : 0.43);
  part((back + 0.54) / 2, 1.51, 0, 1.26 - back, 0.16, 1.71, paint);
  part(-0.26, 1.28, 0, 0.15, 0.47, 1.75, paint);
  part(2.16, 0.69, 0, 0.08, 0.29, 0.84, 0x1b2633);
  part(-2.16, 0.66, 0, 0.07, 0.18, 0.55, 0xf9c373);
  if (taxi) part(-0.22, 1.7, 0, 0.36, 0.23, 0.93, 0xffea94);
  for (const side of [-1, 1]) {
    for (const axle of [-1.38, 1.38]) part(axle, 0.32, side * 0.86, 0.65, 0.64, 0.27, 0x0e121e);
    part(2.09, 0.82, side * 0.66, 0.24, 0.35, 0.51, 0xfff6d9);
    part(-2.09, 0.82, side * 0.63, 0.24, 0.31, 0.56, 0xff2649);
  }
}

function metroCar(part, car, stripe) {
  // Stainless shell, black window ribbon, inset sliding doors, and route band.
  part(0, 0.36, 0, 7.32, 0.72, 1.87, 0x192333);
  part(0, 1.31, 0, 7.4, 1.91, 1.99, 0xc0cdd7);
  part(0, 0.71, 0, 7.41, 0.32, 2.02, stripe);
  part(0, 1.42, 0, 7.42, 1.02, 2.03, 0x162238);
  part(0, 2.24, 0, 7.45, 0.14, 2.06, stripe);
  part(0, 2.37, 0, 7.32, 0.18, 1.87, 0x93a7ba);
  for (const end of [-1, 1]) {
    const door = end * 2.35;
    part(door, 1.25, 0, 1.36, 1.76, 2.04, 0x556575);
    part(door, 1.43, 0, 1.08, 0.77, 2.055, 0x91c2d3);
    part(door, 1.25, 0, 0.105, 1.76, 2.07, 0x202e44);
    part(end * 3.35, 1.44, 0, 0.42, 0.66, 2.05, 0x97c8de);
    part(end * 0.77, 1.46, 0, 1.34, 0.76, 2.05, car % 3 === 1 ? 0xffe5ad : 0xc3f4ff);
    part(end * 0.77, 1.75, 0, 1.34, 0.12, 2.06, 0xfff6d6);
    part(end * 0.77, 1.46, 0, 0.076, 0.79, 2.07, 0x394959);
    part(end * 2.48, 0.19, 0, 1.32, 0.38, 1.79, 0x111a2a);
    // Paired condenser grilles and cable trays are visible from the launch ramps.
    part(end * 1.65, 2.59, 0, 1.97, 0.3, 1.42, 0x596879);
    for (const vent of [-0.52, 0, 0.52]) {
      part(end * 1.65 + vent, 2.76, 0, 0.36, 0.055, 1.06, 0x2d3b50);
    }
    part(0, 2.51, end * 0.8, 6.9, 0.1, 0.085, 0x596979);
  }
  if (car < METRO_CARS - 1) {
    part(-4.2, 1.28, 0, 1.04, 1.94, 1.74, 0x182031);
    for (const ring of [-4.44, -4, -3.76]) part(ring, 1.28, 0, 0.09, 2.02, 1.8, 0x384453);
  }
  if (car === 0 || car === METRO_CARS - 1) {
    const end = car === 0 ? 1 : -1;
    part(end * 3.73, 1.45, 0, 0.13, 1.24, 1.96, 0x132035);
    part(end * 3.76, 1.43, 0, 0.09, 0.72, 1.69, 0x3e627f);
    part(end * 3.8, 1.43, 0, 0.05, 0.74, 0.09, 0x142237);
    part(end * 3.76, 0.34, 0, 0.14, 0.16, 1.85, 0x31455b);
    part(end * 3.78, 1.94, 0, 0.08, 0.19, 0.92, 0xffb448);
    for (const side of [-1, 1]) {
      part(end * 3.73, 0.7, side * 0.64, 0.2, 0.28, 0.46, car === 0 ? 0xfff5d5 : 0xff3152);
    }
  }
}

/** @param {() => number} random */
export function createNightShiftTraffic(random) {
  const movers = [];
  const parts = [];
  const matrix = new THREE.Matrix4();
  const vehicle = (alongX, dir, offset, y, start, speed, min, span) => {
    const mover = { alongX, dir, start, speed, min, span, first: parts.length, count: 0 };
    movers.push(mover);
    return (forward, up, across, length, height, width, color, shear = 0) => {
      matrix.makeScale(alongX ? length : width, height, alongX ? width : length);
      matrix.elements[alongX ? 4 : 6] = dir * shear;
      const cross = offset + across;
      matrix.setPosition(alongX ? 0 : cross, y + up, alongX ? cross : 0);
      parts.push({ transform: matrix.clone(), delta: dir * forward, color });
      mover.count++;
    };
  };

  // Opposing lanes keep right. Reserve four of seven block-length slots per lane.
  // The cross traffic passes half a block later, including after the 378 m wrap.
  const paint = [0x5481a7, 0xd2555c, 0xe6ebdd, 0x3b96a0, 0x8889af, 0xefad35, 0x556077];
  const block = 54;
  const streetSpan = 7 * block;
  let streetLane = 0;
  for (const offset of AVENUES) {
    if (offset === 0) continue;
    for (const alongX of [false, true]) {
      for (const dir of [-1, 1]) {
        const lane = offset + (alongX ? dir : -dir) * 2.48;
        const slot = Math.floor(random() * 7);
        const paletteStart = (streetLane++ * 3 + slot) % paint.length;
        for (const n of [0, 1, 3, 5]) {
          const phase = (slot + n + (alongX ? 0 : 0.5)) * block + random() * 9 - 4.5;
          const part = vehicle(alongX, dir, lane, ROAD_Y, phase, 15.5, -streetSpan / 2, streetSpan);
          const tint = paint[(paletteStart + n) % paint.length];
          streetCar(part, tint, random() < 0.35, tint === 0xefad35);
        }
      }
    }
  }
  const streetCars = movers.length;
  const lamps = makeHeadlights(streetCars);
  for (let i = 0; i < streetCars; i++) {
    const { dir, alongX, first } = movers[i];
    const position = parts[first].transform.elements;
    matrix.makeRotationY(alongX ? -dir * Math.PI / 2 : dir > 0 ? Math.PI : 0);
    matrix.setPosition(position[12], ROAD_Y + 0.045, position[14]);
    lamps.setMatrixAt(i, matrix);
  }

  // Each entire train wraps as one unit between the end piers, including its cab lights.
  const streetParts = parts.length;
  const spacing = 8.4;
  const nose = 3.83;
  const tail = (METRO_CARS - 1) * spacing + nose;
  for (const dir of [-1, 1]) {
    const track = BRIDGE_Z + dir * TRACK;
    const part = vehicle(true, dir, track, BRIDGE_Y + 1.05, dir < 0 ? -95 : 80, 28,
      -END_PIER + (dir < 0 ? nose : tail), 2 * END_PIER - nose - tail);
    for (let car = 0; car < METRO_CARS; car++) {
      metroCar((forward, up, across, length, height, width, color) => {
        part(forward - spacing * car, up, across, length, height, width, color);
      }, car, dir > 0 ? 0x21e1f5 : 0xff489b);
    }
  }

  // Directional face tint keeps the roofs, windscreens and body sides distinct at night.
  const geometry = new THREE.BoxGeometry();
  const normals = geometry.attributes.normal;
  const colors = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const light = 0.78 + 0.36 * normals.getY(i) + 0.1 * normals.getX(i);
    colors.fill(light, i * 3, i * 3 + 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const traffic = new THREE.InstancedMesh(geometry, material, parts.length);
  traffic.name = "night-shift-street-traffic";
  traffic.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, ROAD_Y, 0), 270);
  traffic.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  traffic.add(lamps);
  const tint = new THREE.Color();
  const trafficArray = traffic.instanceMatrix.array;
  const lampsArray = lamps.instanceMatrix.array;
  const deltas = new Float32Array(parts.length);
  parts.forEach(({ transform, delta, color }, i) => {
    traffic.setMatrixAt(i, transform);
    traffic.setColorAt(i, tint.setHex(color));
    deltas[i] = delta;
  });

  return {
    traffic,
    diagnostics: {
      trafficCount: traffic.count, streetCarCount: streetCars,
      metroPartCount: traffic.count - streetParts, metroCarCount: METRO_CARS * 2,
    },
    update(seconds) {
      // All rotation, size and transverse offsets are static. Only the translation
      // along the street (matrix column 4) changes, once per car or complete train.
      for (let i = 0; i < movers.length; i++) {
        const { start, dir, speed, min, span, alongX, first, count } = movers[i];
        const head = min + THREE.MathUtils.euclideanModulo(start + dir * speed * seconds - min, span);
        const axis = alongX ? 12 : 14;
        for (let j = first; j < first + count; j++) {
          trafficArray[j * 16 + axis] = head + deltas[j];
        }
        if (i < streetCars) lampsArray[i * 16 + axis] = head;
      }
      traffic.instanceMatrix.needsUpdate = true;
      lamps.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      lamps.dispose();
      lamps.geometry.dispose();
      lamps.material.map.dispose();
      lamps.material.dispose();
    },
  };
}
