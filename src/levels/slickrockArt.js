import { createHighliner } from "./slickrockHighliner.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";
import { buildRiverRoad, buildPickupBody } from "./slickrockRoad.js";
import { buildCanyonRelief } from "./slickrockRelief.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createCanyonActivities } from "./slickrockActivities.js";
import { SLICKROCK_AERIAL } from "./slickrockPreview.js";
import { getWebGpuTsl } from "../scene.js";

const BASIN_Y = -140;

// Red Rock has one fixed sun and fixed scenery transforms. The canyon batches
// end with distant scenery. Trim only the suffix wholly outside the sun's box.
// Keep original order, per-instance colors and the quality tier's camera count.
export function limitRockShadowInstances(mesh) {
  let limit;
  let saved;
  mesh.onBeforeShadow = (_renderer, _object, _camera, sunCamera) => {
    if (limit === undefined) {
      const clip = new THREE.Matrix4().multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
      clip.multiply(mesh.matrixWorld);
      const matrix = new THREE.Matrix4();
      const bounds = new THREE.Box3();
      const unit = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      limit = mesh.instanceMatrix.count;
      while (limit > 0) {
        mesh.getMatrixAt(limit - 1, matrix);
        bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix.premultiply(clip));
        if (bounds.intersectsBox(unit)) break;
        limit--;
      }
    }
    saved = mesh.count;
    mesh.count = Math.min(saved, limit);
  };
  mesh.onAfterShadow = () => { mesh.count = saved; };
}

const DESERT_SKY_GRADIENT = `
  vec3 desertSkyGradient(vec3 ray) {
    float h = max(ray.y, 0.0);
    vec3 horizon = vec3(0.49, 0.60, 0.70);
    vec3 midSky = vec3(0.15, 0.39, 0.66);
    vec3 zenith = vec3(0.048, 0.17, 0.52);
    vec3 dust = vec3(0.61, 0.47, 0.35);
    vec3 sky = mix(horizon, midSky, smoothstep(0.0, 0.22, h));
    sky = mix(sky, zenith, smoothstep(0.18, 0.72, h));
    return mix(sky, dust, exp(-h * 14.0) * 0.12 + smoothstep(0.0, 0.42, -ray.y) * 0.50);
  }
`;

const AERIAL_PERSPECTIVE = `
  ${DESERT_SKY_GRADIENT}
  vec3 canyonAerialPerspective(vec3 color, vec3 p) {
    float dist = length(p - cameraPosition);
    // Dustier air sits in the gorge; the cap breathes clear desert air. Linear + quadratic
    // optical depth (constants in slickrockPreview.js): the near field stays clean while the
    // 100 / 300 / 700 m tiers separate monotonically instead of landing on one value.
    float dust = 1.0 - smoothstep(-135.0, -14.0, p.y);
    float d = max(0.0, dist - ${SLICKROCK_AERIAL.near.toFixed(1)});
    float air = mix(1.0, ${SLICKROCK_AERIAL.dustBoost.toFixed(2)}, dust);
    float scatter = 1.0 - exp(-(d * air * ${SLICKROCK_AERIAL.linear.toFixed(5)}
      + pow(d * air * ${SLICKROCK_AERIAL.quad.toFixed(5)}, 2.0)));
    vec3 ray = normalize(p - cameraPosition + vec3(0.0, 0.001, 0.0));
    vec3 highHaze = mix(vec3(0.42, 0.55, 0.68), vec3(0.32, 0.46, 0.62),
      smoothstep(0.0, 0.55, ray.y));
    vec3 gorgeHaze = vec3(0.61, 0.42, 0.29);
    vec3 hazed = mix(color, mix(highHaze, gorgeHaze, dust * 0.85), scatter);
    // Retain the silhouettes of the last mesas inside the 600 m far plane.
    hazed = mix(hazed, desertSkyGradient(ray), smoothstep(460.0, 595.0, dist) * 0.16);
    float valley = 1.0 - smoothstep(-75.0, 25.0, p.y);
    float deepGorge = 1.0 - smoothstep(-135.0, -90.0, p.y);
    float glint = pow(max(0.0, dot(ray, normalize(vec3(-58.0, 56.0, 46.0)))), 6.0);
    float layer = smoothstep(115.0, 385.0, dist) * (0.22 + 0.09 * glint)
      + 0.14 * valley * smoothstep(75.0, 215.0, dist);
    vec3 midVeil = mix(vec3(0.32, 0.46, 0.62), vec3(0.56, 0.54, 0.54), valley * 0.55 + 0.25 * glint);
    vec3 veil = mix(midVeil, vec3(0.64, 0.44, 0.31), deepGorge * 0.55);
    return mix(hazed, veil, layer * 0.42);
  }
`;

const AERIAL_OUTPUT = `outgoingLight = canyonAerialPerspective(outgoingLight, canyonPoint);
  #include <opaque_fragment>`;

/**
 * Deterministic PRNG (Mulberry32) so canyon textures, formations, and foliage
 * scatter are reproducible across builds and visual captures.
 * @param {number} seed
 * @returns {() => number}
 */
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Distant-formation silhouettes. The horizon used to be one flat-topped trapezoid repeated
 * eighteen times, which is what made 300-1000 m read as a row of cardboard cutouts. Four
 * archetypes here — pedestal, blade-fin cluster, stepped bench, and a talus cone carrying a
 * caprock knob — and the scatter loops below assign one per site from a dedicated PRNG.
 *
 * Rows are `[height, radius]` in metres from the formation's own base, ascending in height
 * with positive finite radii. `buildFormation` depends on both: a non-ascending row inverts
 * one side's winding and opens a hole straight through the silhouette.
 *
 * @param {number} kind
 * @param {{ height: number, radius: number, rand: () => number }} spec
 * @returns {{ rows: Array<[number, number]>, stretchZ: number, flute: number, crestRelief: (x: number, z: number) => number }}
 */
export function distantSilhouette(kind, { height: h, radius: r, rand }) {
  // ±8% per-site radius jitter so repeated archetypes never line up as a rank.
  /** @param {number} frac @param {number} scale @returns {[number, number]} */
  const at = (frac, scale) => [h * frac, r * scale * (1 + (rand() - 0.5) * 0.16)];
  const archetype = ((kind % 4) + 4) % 4;
  const crestRelief = (x, z) => {
    const along = x / r;
    const across = z / r;
    switch (archetype) {
      case 1:
        // A broken shoulder below the taller blade.
        return h * (0.22 * along - 0.16 * across
          - 0.065 * (1 - THREE.MathUtils.smoothstep(along, -0.15, -0.04)));
      case 2:
        return h * (0.06 * along - 0.056 * (1 - THREE.MathUtils.smoothstep(along, -0.42, -0.27)));
      case 3:
        return h * (0.038 - 0.29 * Math.hypot(along - 0.07, 1.45 * across));
      default:
        return h * (0.046 * along + 0.019 * Math.sin(along * 6 + across * 3)
          - 0.075 * Math.max(0, 1 - Math.abs(along + 0.05) * 3.5));
    }
  };
  switch (archetype) {
    case 1: // Blade-fin cluster: narrow and tall, with a stepped spur on one flank.
      return {
        rows: [at(0, 1.10), at(0.18, 0.86), at(0.52, 0.62), at(0.56, 0.68), at(0.90, 0.42), at(1, 0.30)],
        stretchZ: 0.52 + rand() * 0.16,
        flute: 0.24,
        crestRelief,
      };
    case 2: // Stepped bench: wide, two ledges, a hard shoulder break partway up.
      return {
        rows: [at(0, 1.22), at(0.30, 1.02), at(0.52, 1.06), at(0.64, 0.80), at(0.84, 0.84), at(1, 0.58)],
        stretchZ: 0.54 + rand() * 0.20,
        flute: 0.15,
        crestRelief,
      };
    case 3: // Talus cone under a caprock knob — a rounded base, not a slab.
      return {
        rows: [at(0, 1.25), at(0.45, 0.78), at(0.72, 0.46), at(0.80, 0.52), at(1, 0.34)],
        stretchZ: 0.62 + rand() * 0.24,
        flute: 0.11,
        crestRelief,
      };
    default: // Pedestal: the shipped profile, kept as the majority shape.
      return {
        rows: [at(0, 1.32), at(0.35, 1.00), at(0.62, 0.83), at(0.76, 0.90), at(0.96, 0.73), at(1, 0.68)],
        stretchZ: 0.52 + rand() * 0.20,
        flute: 0.18,
        crestRelief,
      };
  }
}

/** A bounded pool of soft, world-space puffs. Sample rendered motion so remote carts
 * and bots use the same visual path without reading or changing physics bodies.
 * @param {(x:number,z:number)=>{onCap:boolean,y:number}} sample
 * @param {{reducedMotion?:boolean}} options
 */
export function createCartDust(sample, { reducedMotion = false } = {}) {
  const capacity = 384;
  const dustTsl = getWebGpuTsl();
  const spriteMaterial = dustTsl?.createSlickrockCartDustTsl?.();
  // WebGPU points are one pixel. PointsNodeMaterial sizes a mesh quad per puff.
  const Attribute = spriteMaterial ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
  const positions = new Attribute(new Float32Array(capacity * 3), 3);
  const births = new Attribute(new Float32Array(capacity).fill(-1), 1);
  const geometry = spriteMaterial ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  if (geometry instanceof THREE.InstancedBufferGeometry) {
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.setIndex(quad.index);
    geometry.setAttribute("position", quad.attributes.position);
    geometry.setAttribute("uv", quad.attributes.uv);
    geometry.instanceCount = capacity;
    geometry.setAttribute("puffOrigin", positions);
  } else {
    geometry.setAttribute("position", positions);
  }
  geometry.setAttribute("birth", births);
  const material = spriteMaterial ?? new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { elapsed: { value: 0 } },
    vertexShader: `
      attribute float birth;
      uniform float elapsed;
      varying float age;
      varying float eddy;
      void main() {
        age = (elapsed - birth) / 0.55;
        eddy = fract(birth * 37.31);
        float lift = clamp(age, 0.0, 1.0);
        vec3 p = position;
        p.y += (0.24 + 0.46 * eddy) * lift;
        p.xz += vec2(0.65, eddy - 0.5) * lift * lift;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = age >= 1.0 ? 1.0 :
          clamp((1.36 + 3.8 * lift + 0.55 * eddy) * 480.0 / max(1.0, -view.z), 1.0, 162.0);
      }`,
    fragmentShader: `
      varying float age;
      varying float eddy;
      void main() {
        if (age < 0.0 || age >= 1.0) discard;
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        // Wind lifts a lighter wisp off the dense, ochre wheel plume.
        vec2 core = uv * vec2(1.0, 1.35) - vec2(0.0, 0.18);
        vec2 wisp = (uv - vec2(eddy * 0.74 - 0.37, -0.28)) * 1.72;
        float cloud = 1.0 - smoothstep(0.0, 1.0, dot(core, core));
        float veil = 1.0 - smoothstep(0.0, 1.0, dot(wisp, wisp));
        float breakup = sin(uv.x * 9.0 + eddy * 21.0 + age * 3.0) * sin(uv.y * 8.0 - age * 4.0);
        float fleck = sin(uv.x * 23.0 + eddy * 33.0 + age * 2.0) * cos(uv.y * 18.0 + 13.0 * eddy);
        float alpha = (0.26 * cloud + 0.12 * veil) * (1.0 - age) * (0.80 + 0.32 * breakup + 0.16 * fleck);
        gl_FragColor = vec4(mix(vec3(0.46, 0.17, 0.055), vec3(0.87, 0.53, 0.22), veil), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = spriteMaterial ? new THREE.Mesh(geometry, material) : new THREE.Points(geometry, material);
  mesh.name = "slickrock-cart-dust";
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Keep a bounded pool. Launch chips only when a tire skids on the cap.
  const chips = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.038),
    new THREE.MeshStandardMaterial({color:0x9d5533}), 48);
  chips.name = "slickrock-rock-chips";
  chips.frustumCulled = false;
  chips.count = 0;
  const fragments = Array.from({length:48}, () => ({birth:-1,x:0,y:0,z:0,vx:0,vz:0,vy:0}));
  let fragmentIndex = 0;
  const pose = new THREE.Object3D();
  const tracks = new WeakMap();
  const right = new THREE.Vector3();
  const wheel = new THREE.Vector3();
  let cursor = 0;
  let lastBirth = -1;
  let density = 1;

  function update(t, carts) {
    if (reducedMotion) return;
    material.uniforms.elapsed.value = t;
    for (const cart of carts ?? []) {
      const model = cart?.mesh;
      if (!model) continue;
      if (!model.visible || cart.respawnAtMs != null || cart.isSuddenDeathSpectator ||
          cart.hopAirborne || cart.hopAwaitingLand || cart.isShattering) {
        tracks.delete(model);
        continue;
      }
      const { x, z } = model.position;
      let prev = tracks.get(model);
      if (!prev) {
        prev = { x, z, t, next: t, side: 1, wheels: [null, null] };
        tracks.set(model, prev);
      }
      const dt = t - prev.t;
      const dx = x - prev.x;
      const dz = z - prev.z;
      prev.x = x;
      prev.z = z;
      prev.t = t;
      const distance = Math.hypot(dx, dz);
      const speed = dt > 0 ? distance / dt : 0;
      const moving = dt <= .2 && speed >= 2 && speed <= 60;
      // Space samples by travel distance so the two tracks stay continuous
      // at low frame rates without getting denser at high frame rates.
      right.set(1, 0, 0).applyQuaternion(model.quaternion);
      const slip = moving ? Math.abs(dx * right.x + dz * right.z) / distance : 0;
      const spacing = .34 / (density * (1 + .25 * slip));
      for (let i = 0; i < 2; i++) {
        wheel.set(i ? .76 : -.76, 0, 1.04).applyQuaternion(model.quaternion).add(model.position);
        const ground = sample(wheel.x, wheel.z);
        if (!ground.onCap || Math.abs(wheel.y - ground.y - 1.2) > .32) {
          prev.wheels[i] = null;
          continue;
        }
        wheel.y = ground.y + .12;
        const old = prev.wheels[i];
        if (!old || !moving) {
          if (old) old.copy(wheel);
          else prev.wheels[i] = wheel.clone();
          continue;
        }
        const length = old.distanceTo(wheel);
        if (length > 3) {
          old.copy(wheel);
          continue;
        }
        const steps = Math.floor(length / spacing);
        for (let j = 1; j <= steps; j++) {
          const fraction = j * spacing / length;
          positions.setXYZ(cursor, old.x + (wheel.x - old.x) * fraction,
            old.y + (wheel.y - old.y) * fraction, old.z + (wheel.z - old.z) * fraction);
          births.setX(cursor, t - (1 - fraction) * dt - i * .003);
          cursor = (cursor + 1) % capacity;
        }
        if (steps) {
          old.lerp(wheel, steps * spacing / length);
          positions.needsUpdate = births.needsUpdate = true;
          lastBirth = t;
        }
      }
      if (!moving || t < prev.next) continue;
      const contact = prev.wheels[prev.side > 0 ? 1 : 0];
      if (!contact) continue;
      prev.next = t + 1 / (density * Math.min(36, 3 + speed * 0.85 + slip * 14));
      if (density > .5 && speed > 5 && slip > .19) {
        const fragment = fragments[fragmentIndex];
        const push = prev.side * (1.4 + 1.1 * Math.sin(fragmentIndex * 23));
        fragmentIndex = (fragmentIndex + 1) % fragments.length;
        fragment.birth = t;
        fragment.x = contact.x;
        fragment.y = contact.y - .06;
        fragment.z = contact.z;
        fragment.vx = right.x * push + .35;
        fragment.vz = right.z * push;
        fragment.vy = 1.55 + Math.min(1, speed * slip * .13);
      }
      prev.side *= -1;
    }
    chips.count = 0;
    for (const f of fragments) {
      const age = t - f.birth;
      if (age < 0 || age >= .51 || density <= .5) continue;
      const y = f.y + age * (f.vy - 4.905 * age);
      if (y < f.y - .04) continue;
      pose.position.set(f.x + f.vx * age, y, f.z + f.vz * age);
      pose.rotation.set(age * 13, f.vx * 4, age * 17);
      pose.scale.set(1.4, .64, 1);
      pose.updateMatrix();
      chips.setMatrixAt(chips.count++, pose.matrix);
    }
    if (chips.count) chips.instanceMatrix.needsUpdate = true;
    mesh.visible = t >= lastBirth && t - lastBirth < 0.55;
  }

  function applyQualityTier(knobs) {
    density = THREE.MathUtils.clamp(knobs?.dustMul ?? 1, 0.45, 1);
  }
  return { mesh, chips, update, applyQualityTier };
}

/**
 * Bakes a tileable 1024x1024 sandstone texture (RG normal, B roughness, A pigment) from
 * one causal geological heightfield (truncated cross-bedding laminae, dual-scale polygonal joint
 * fractures, leached caliche mineral rims, wind-cut pitting, and desert varnish patina), plus a
 * dedicated 256x256 close-up micro-grain & tire-polish detail texture (RG=normal, B=roughness, A=grain).
 */
function sandstoneTextureSet() {
  const size = 1024;
  const pixelCount = size * size;
  const macroBytes = new Uint8Array(pixelCount * 4);
  const heightField = new Float32Array(pixelCount);

  const random = makeRng(61277);
  const latSize = 64;
  const lattice = Float32Array.from({ length: latSize * latSize }, random);

  function noise(u, v, frequency) {
    const x = u * frequency;
    const y = v * frequency;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const x0 = ((ix % frequency) + frequency) % frequency;
    const x1 = (x0 + 1) % frequency;
    const y0 = (((iy % frequency) + frequency) % frequency) * latSize;
    const y1 = (((iy + 1) % frequency + frequency) % frequency) * latSize;
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = lattice[x0 + y0];
    const b = lattice[x1 + y0];
    const c = lattice[x0 + y1];
    const d = lattice[x1 + y1];
    const ab = a + (b - a) * fx;
    const cd = c + (d - c) * fx;
    return ab + (cd - ab) * fy;
  }

  // Precompute Voronoi cell jitter for the 7x7 joint network.
  const cellsA = 7;
  const jitterAX = new Float32Array(cellsA * cellsA);
  const jitterAY = new Float32Array(cellsA * cellsA);
  for (let i = 0; i < cellsA * cellsA; i++) {
    jitterAX[i] = 0.14 + 0.72 * random();
    jitterAY[i] = 0.14 + 0.72 * random();
  }

  const invSize = 1 / size;
  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    const sinV2 = Math.sin(v * twoPi);
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      const swell = noise(u, v, 4);
      const mid = noise(u, v, 12);
      const grain = noise(u, v, 32);
      const fineNoise = noise(u, v, 64);

      // Truncated eolian dune cross-bedding: primary sweeping beds intersecting low-angle foresets.
      const bedPrimary = v + 0.14 * swell + 0.052 * Math.sin(u * twoPi) + 0.02 * mid;
      const bedForeset = v + 0.056 * Math.sin(u * twoPi + 0.8) + 0.11 * mid + 0.035 * sinV2;
      const unconformity = Math.min(1, Math.max(0, (swell - 0.36) * 3.2));
      const activeBed = bedPrimary + (bedForeset - bedPrimary) * (unconformity * 0.42);

      const seamWave = 0.5 + 0.5 * Math.cos(activeBed * twoPi * 15);
      const seam = seamWave * seamWave * seamWave * seamWave * seamWave * seamWave;
      const mineralRib = Math.max(0, 1 - Math.abs(seamWave - 0.76) * 7.5) * (0.45 + 0.55 * mid);
      const fineLaminae = Math.sin(activeBed * twoPi * 58) * (1.5 + 3.4 * swell);

      // Polygonal slickrock joint fractures + pale leached caliche halos along crack shoulders.
      const px = u * cellsA + 0.15 * (grain - 0.5);
      const py = v * cellsA + 0.17 * (mid - 0.5);
      const bpx = Math.floor(px);
      const bpy = Math.floor(py);
      let nearest = 10;
      let second = 10;
      for (let dy = -1; dy <= 1; dy++) {
        const cy = bpy + dy;
        const wy = ((cy % cellsA) + cellsA) % cellsA;
        for (let dx = -1; dx <= 1; dx++) {
          const cx = bpx + dx;
          const wx = ((cx % cellsA) + cellsA) % cellsA;
          const cid = wx + cellsA * wy;
          const ddx = cx + jitterAX[cid] - px;
          const ddy = cy + jitterAY[cid] - py;
          const dist = ddx * ddx + ddy * ddy;
          if (dist < nearest) {
            second = nearest;
            nearest = dist;
          } else if (dist < second) {
            second = dist;
          }
        }
      }
      const edgeGap = second - nearest;
      const crackMask = Math.min(1, Math.max(0, (swell - 0.26) * 4.2));
      const fracture = Math.max(0, 1 - edgeGap * 68) * crackMask;
      const calicheHalo = Math.max(0, 1 - Math.abs(edgeGap - 0.024) * 48) * crackMask * (0.4 + 0.6 * grain);

      // Clustered wind-abraded tafoni pits & desert varnish patina patches.
      const pitField = Math.max(0, fineNoise - 0.64) * Math.max(0, mid - 0.48) * 7.5;
      const patina = Math.max(0, grain - 0.52) * Math.max(0, swell - 0.40) * 145;
      const speckle = (fineNoise - 0.5) * 10 + (random() - 0.5) * 5;

      const idx = y * size + x;
      heightField[idx] = 0.5
        + (swell - 0.5) * 0.22
        + (mid - 0.5) * 0.13
        + (grain - 0.5) * 0.075
        + (fineNoise - 0.5) * 0.04
        + mineralRib * 0.065
        + calicheHalo * 0.045
        + fineLaminae * 0.015
        - seam * 0.24
        - pitField * 0.16
        - fracture * 0.52;

      // Balanced sandstone pigment: warm iron-oxide strata, dark silt fractures, pale caliche rims.
      const pigment = -48 * fracture
        - patina
        - 16 * pitField
        + 18 * calicheHalo
        + 14 * mineralRib
        + 30 * (swell - 0.5)
        + 16 * (grain - 0.5)
        - 13 * seam
        + fineLaminae
        + speckle;

      const i = idx * 4;
      macroBytes[i + 3] = Math.min(255, Math.max(0, Math.round((pigment + 5 * calicheHalo) * 2 + 160)));

      // Wind-polished silica ribs & caliche rims are smoother (~0.58); fractures & pits matte (~0.97).
      const rough = Math.min(
        0.98,
        Math.max(
          0.56,
          0.79 - 0.09 * swell - 0.08 * mineralRib - 0.05 * calicheHalo
            + 0.16 * fracture + 0.08 * seam + 0.09 * pitField + 0.06 * (grain - 0.5),
        ),
      );
      macroBytes[i + 2] = Math.round(rough * 255);
    }
  }

  // Sobel 3x3 height -> crisp tangent-space normal map.
  const mask = size - 1;
  const hAt = (x, y) => heightField[((y & mask) * size) + (x & mask)];
  const strength = 3.1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = hAt(x - 1, y - 1);
      const l = hAt(x - 1, y);
      const bl = hAt(x - 1, y + 1);
      const tr = hAt(x + 1, y - 1);
      const r = hAt(x + 1, y);
      const br = hAt(x + 1, y + 1);
      const t = hAt(x, y - 1);
      const b = hAt(x, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * 0.25;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * 0.25;
      const nx = -dx * strength;
      const ny = dy * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * size + x) * 4;
      macroBytes[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      macroBytes[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
    }
  }

  // Dedicated 256x256 close-up micro-grain & wind-ripple map for tire-level crispness without Voronoi clutter.
  // Packed RGBA: RG = micro normal XY, B = micro roughness (silica sparkle vs pores), A = subtle tonal grain.
  const mSize = 256;
  const mMask = mSize - 1;
  const microBytes = new Uint8Array(mSize * mSize * 4);
  const microH = new Float32Array(mSize * mSize);
  const invM = 1 / mSize;
  for (let y = 0; y < mSize; y++) {
    const v = y * invM;
    for (let x = 0; x < mSize; x++) {
      const u = x * invM;
      const g1 = noise(u, v, 16);
      const g2 = noise(u, v, 32);
      const g3 = noise(u, v, 64);
      const quartz = random();
      // Subtle eolian sand micro-ripples + cemented quartz sand grains.
      const ripple = 0.5 + 0.5 * Math.sin((v * 11 + u * 3 + 1.6 * g1 + 0.8 * g2) * twoPi);
      const idx = y * mSize + x;
      microH[idx] = ripple * 0.28 + g2 * 0.32 + g3 * 0.26 + quartz * 0.14;
      const i = idx * 4;
      // B: micro roughness (sparkling quartz crystals ~0.50, matte sand matrix ~0.95)
      const mRough = Math.min(1, Math.max(0.45, 0.82 - (quartz > 0.88 ? 0.28 : 0) + 0.14 * (g3 - 0.5)));
      microBytes[i + 2] = Math.round(mRough * 255);
      // A: restrained ±6% tonal grain so close-up rock looks crisp without obscuring cart lines
      const mTone = 0.5 + (g2 - 0.5) * 0.24 + (g3 - 0.5) * 0.18 + (ripple - 0.5) * 0.10 + (quartz - 0.5) * 0.08;
      microBytes[i + 3] = Math.min(255, Math.max(0, Math.round(mTone * 255)));
    }
  }
  const mhAt = (x, y) => microH[((y & mMask) * mSize) + (x & mMask)];
  const mStrength = 1.65;
  for (let y = 0; y < mSize; y++) {
    for (let x = 0; x < mSize; x++) {
      const dx = mhAt(x + 1, y) - mhAt(x - 1, y);
      const dy = mhAt(x, y + 1) - mhAt(x, y - 1);
      const nx = -dx * mStrength;
      const ny = dy * mStrength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * mSize + x) * 4;
      microBytes[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      microBytes[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
    }
  }

  const makeTex = (bytes, dim) => {
    const tex = new THREE.DataTexture(bytes, dim, dim);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    // Request up to 16x anisotropic filtering; WebGLTextures clamps to GPU max automatically.
    tex.anisotropy = 16;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    macroMap: makeTex(macroBytes, size),
    microMap: makeTex(microBytes, mSize),
  };
}

/**
 * Generates planar UVs on any geometry missing them so tangent-space normalMap
 * sampling works cleanly across custom meshes.
 * @param {THREE.BufferGeometry} geo
 * @param {number} [scale]
 */
function ensureWorldUvs(geo, scale = 0.05) {
  if (geo.getAttribute("uv")) return;
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm ? Math.abs(norm.getY(i)) : 0;
    if (ny > 0.6) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else {
      uvs[i * 2] = (x * 0.7 + z * 0.7) * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

/**
 * Lightweight diorama of a highliner. The webbing and articulated figure
 * use two draw calls, and both feet sample the same moving line as the webbing.
 * @param {THREE.Vector3} start
 * @param {THREE.Vector3} end
 */
function createCanyonHighline(start, end) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const span = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const segments = 40;
  // Cross-section is 70 mm across × 170 mm tall, not the other way round: authored as a
  // horizontal plank, the broad face pointed at the sky and the pan 200 m away saw a 0.2 px
  // hairline. Swapping the two axes makes the face that reads from below the tall one, which is
  // how webbing strung between anchors actually presents.
  const corners = [[-0.035, -0.085], [0.035, -0.085], [0.035, 0.085], [-0.035, 0.085]];
  const positions = new Float32Array((segments + 1) * 12);
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    for (const [j, [across, rise]] of corners.entries()) {
      const vertex = i * 4 + j;
      positions[vertex * 3] = start.x + dx * u + across * dz / span;
      positions[vertex * 3 + 1] = rise;
      positions[vertex * 3 + 2] = start.z + dz * u - across * dx / span;
      if (i === 0) continue;
      const next = i * 4 + (j + 1) % 4;
      indices.push(vertex - 4, vertex, next, vertex - 4, next, next - 4);
    }
  }
  const webbingGeo = new THREE.BufferGeometry();
  const webbingPositions = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  webbingGeo.setAttribute("position", webbingPositions);
  webbingGeo.setIndex(indices);
  webbingGeo.boundingSphere = new THREE.Sphere(start.clone().lerp(end, 0.5), start.distanceTo(end) * 0.5 + 5);
  const webbingMat = new THREE.MeshBasicMaterial({ color: 0xf4c768, side: THREE.DoubleSide });
  const webbing = new THREE.Mesh(webbingGeo, webbingMat);
  webbing.name = "slickrock-highline-webbing";

  const { walker, pose } = createHighliner();

  // Turn around just off the ledges and hold a readable pose in reduced-motion mode.
  const inset = 2.5;
  const crossing = span - inset * 2;
  const speed = 0.78;
  const walkTime = crossing / speed;
  const legTime = walkTime + 1.4;
  function lineHeight(u, walkerU, load) {
    const underLoad = u < walkerU ? u / walkerU : (1 - u) / (1 - walkerU);
    return start.y + (end.y - start.y) * u - 4.2 * 4 * u * (1 - u) - load * underLoad;
  }

  let section = 0, baseY = 0, stepScale = 0;
  function webHeight(sample) {
    const index = Math.floor(sample) * 12 + 7; // top of the rendered webbing
    return THREE.MathUtils.lerp(positions[index], positions[index + 12], sample % 1);
  }
  function heightAt(offset) {
    return webHeight(section + offset * stepScale) - baseY;
  }

  let lastTime = NaN;
  function update(t) {
    if (t === lastTime) return;
    lastTime = t;
    const elapsed = walkTime * 0.40 + t;
    const direction = Math.floor(elapsed / legTime) % 2 === 0 ? 1 : -1;
    const legElapsed = elapsed % legTime;
    const distance = Math.min(crossing, legElapsed * speed);
    const along = (inset + distance) / span;
    const walkerU = direction > 0 ? along : 1 - along;
    const stride = 0.62;
    const gait = distance / (stride * 2);
    const stepping = THREE.MathUtils.smoothstep(legElapsed, 0, 0.4)
      * (1 - THREE.MathUtils.smoothstep(legElapsed, walkTime - 0.4, walkTime));
    const balance = Math.sin(gait * Math.PI * 2) * stepping;
    const turn = THREE.MathUtils.smoothstep(legElapsed, walkTime, legTime);
    const load = 0.7 * Math.sin(Math.PI * walkerU);

    for (let i = 0; i <= segments; i++) {
      const height = lineHeight(i / segments, walkerU, load);
      for (let j = 0; j < corners.length; j++) positions[i * 12 + j * 3 + 1] = height + corners[j][1];
    }
    webbingPositions.needsUpdate = true;

    // Sample the actual segment beneath the boots, including the change
    // in webbing slope when turning around on either side of the gorge.
    section = walkerU * segments;
    stepScale = direction * segments / span;
    baseY = webHeight(section);
    walker.position.set(start.x + dx * walkerU, baseY, start.z + dz * walkerU);
    walker.rotation.y = yaw + Math.PI * (turn + (direction < 0 ? 1 : 0));
    pose(gait, balance, stepping, stride, Math.PI * turn, heightAt, t);
  }

  return { webbing, walker, update, start, end };
}

/**
 * Builds the carved 3D canyon escarpment, directional La Sal Mountains,
 * open western red canyon country, hero Moab formations, river road + pickup,
 * riparian cottonwoods, cliff junipers, soaring birds, and Moab sky.
 *
 * @param {THREE.Group} root
 * @param {{
 *   floor: THREE.Mesh,
 *   butteCliff: THREE.Mesh,
 *   basin: THREE.Mesh,
 *   river: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>,
 *   rim: THREE.Vector3[],
 *   sampleSurface: (x:number,z:number)=>{onCap:boolean,y:number},
 *   waterY: number,
 *   upperLedgeSpots: Array<{ x: number, y: number, z: number, angle: number }>,
 *   lowerLedgeSpots: Array<{ x: number, y: number, z: number, angle: number }>,
 *   riverX: (z: number) => number,
 *   roadX: (z: number) => number,
 *   sampleBasinHeight: (x: number, z: number) => number,
 *   detailedDeck?: boolean,
 *   routeEndZ: number,
 *   sunDirection: THREE.Vector3,
 * }} ctx
 */
export function dressCanyon(root, ctx) {
  const {
    floor,
    butteCliff,
    basin,
    river,
    rim,
    waterY,
    upperLedgeSpots,
    lowerLedgeSpots,
    riverX,
    roadX,
    sampleBasinHeight,
    routeEndZ,
    sunDirection,
  } = ctx;

  const heat = new THREE.Vector2();
  let relief;
  const texSet = sandstoneTextureSet();
  const extras = [];
  const ownedGeometries = [];
  const ownedTextures = [texSet.macroMap, texSet.microMap];

  const rand = makeRng(17031);

  /**
   * Injects true 3-axis world-space triplanar sandstone projection across albedo, normal,
   * and roughness (zero UV stretching on banked shoulders, sheer NE/SW/NW/SE cliff walls,
   * and spires), plus continuous sedimentary strata, dark satin manganese desert varnish,
   * pale leached caliche mineral rims, and close-up tire-level micro-grain detail.
   *
   * `isRoad` swaps the triplanar chain for the same macro map sampled through the mesh's own
   * UVs, so the graded river road keeps its asphalt tone and gains the depth cue the rock
   * already had. Everything shared — fog off, the aerial-perspective output — still applies.
   */
  const webGpuTsl = getWebGpuTsl();
  function weather(material, opts = {}) {
    if (webGpuTsl?.createSlickrockRockTsl) {
      const tslMat = webGpuTsl.createSlickrockRockTsl(material, {
        ...opts,
        heat,
        microMap: texSet.microMap,
        macroMap: texSet.macroMap,
        sunDirection,
      });
      extras.push(tslMat);
      return tslMat;
    }
    const isCap = opts.isCap === true;
    const isBasin = opts.isBasin === true;
    const isTower = opts.isTower === true;
    const isRoad = opts.isRoad === true;
    const hasTalus = isTower || opts.hasTalus === true;
    const hasMineralWash = opts.hasMineralWash === true;
    const canyonWall = !isCap && !isBasin && !isRoad;
    material.fog = false;
    material.customProgramCacheKey = () => `slickrock-geo-${isCap ? (opts.detailedDeck ? "cap-wear" : "cap") : isTower ? "tower" : isBasin ? "basin" : isRoad ? "road" : hasMineralWash ? "landmark" : hasTalus ? "talus" : "cliff"}`;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uHeat = {value: heat};
      shader.uniforms.uMicroMap = { value: texSet.microMap };
      shader.uniforms.uMacroMap = { value: texSet.macroMap };
      shader.uniforms.uRockNormalScale = { value: opts.normalScale ?? 1.15 };
      if (canyonWall) shader.uniforms.uCliffSun = { value: sunDirection };
      shader.vertexShader = "varying vec3 canyonPoint;\nvarying vec3 canyonNormal;\n"
        + (isTower ? "attribute float towerLip;\nvarying float canyonLip;\n" : "")
        + (isRoad ? "varying vec2 canyonRoadUv;\n" : "")
        + shader.vertexShader.replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\ncanyonPoint=(modelMatrix*vec4(transformed,1.)).xyz;\ncanyonNormal=normalize(mat3(modelMatrix)*normal);\n"
            + (isTower ? "canyonLip=towerLip;" : "")
            + (isRoad ? "canyonRoadUv=uv;" : ""),
        );
      if (canyonWall) {
        shader.vertexShader = "uniform vec2 uHeat;\n" + shader.vertexShader.replace("#include <project_vertex>", `
          #include <project_vertex>
          vec3 rock = (modelMatrix * vec4(transformed, 1.)).xyz;
          float wave = sin(dot(rock, vec3(0.16, 0.23, 0.11)) + uHeat.x * 2.2)
            + 0.30 * sin(dot(rock, vec3(-0.21, 0.31, 0.17)) - uHeat.x * 2.7);
          gl_Position.y += uHeat.y * smoothstep(95.0, 200.0, -mvPosition.z) * gl_Position.w * 0.0030 * wave;
        `);
      }
      shader.fragmentShader = `uniform vec2 uHeat;
        uniform sampler2D uMicroMap, uMacroMap;
        uniform float uRockNormalScale;
        ${canyonWall ? "uniform vec3 uCliffSun;" : ""}
        varying vec3 canyonPoint, canyonNormal;
        ${isTower ? "varying float canyonLip;" : ""}
        ${isRoad ? "varying vec2 canyonRoadUv;" : ""}
        ${AERIAL_PERSPECTIVE}
        vec3 sandstoneColor(float packedPigment) {
          float pigment = (packedPigment * 255.0 - 160.0) * 0.5;
          vec3 srgb = clamp((vec3(230.0, 213.0, 196.0) + pigment * vec3(0.64, 0.92, 1.06)) / 255.0, 0.0, 1.0);
          return pow((srgb + 0.055) / 1.055, vec3(2.4));
        }\n`
        + shader.fragmentShader
          .replace("#include <opaque_fragment>", AERIAL_OUTPUT)
          .replace("#include <lights_fragment_end>", `
          #include <lights_fragment_end>
          ${canyonWall ? `
          // Blue sky bounce separates shaded fins from the warm faces behind them.
          // Use the broad face normal so small cracks do not sparkle in motion.
          float skyFill = (1.0 - capBlend) * (1.0 - sandCover)
            * (1.0 - smoothstep(-0.18, 0.48, dot(wn, uCliffSun)));
          reflectedLight.indirectDiffuse += vec3(0.012, 0.021, 0.042)
            * skyFill * overhangShade * (0.65 + 0.35 * geo.g);
          ` : ""}
          ${isCap || isTower ? `
          // Keep the cool sky fill on the walls. Soften its reflection on dry sandstone.
          vec3 sheen = mix(vec3(1.0), vec3(0.76, 0.42, 0.24), capBlend);
          reflectedLight.directSpecular *= sheen;
          reflectedLight.indirectSpecular *= sheen;
          ` : ""}`)
          .replace("#include <color_fragment>", isRoad ? `
          #include <color_fragment>
          // The strip's own UVs: uv.y advances 0.4 per 4.8 m station (so ~12 m per texture
          // repeat along 1300 m of canyon) and uv.x runs 0..1 across the 4.2 m of width, which
          // ×3 gives a 1.4 m grain — about 7 px from the cap at 4.8 px/m. Alpha is the packed
          // sandstone pigment centred on 0.63, mapped to a ±12% value mottle so the road reads
          // as graded gravel-asphalt instead of the one flat 0x524c47 fill it was.
          vec4 roadSample = texture2D(uMacroMap, canyonRoadUv * vec2(3.0, 1.0));
          diffuseColor.rgb *= 1.0 + (roadSample.a - 0.63) * 0.80;
          ` : `
          #include <color_fragment>
          vec3 p = canyonPoint;
          vec3 wn = normalize(canyonNormal);
          #ifdef DOUBLE_SIDED
            wn *= gl_FrontFacing ? 1.0 : -1.0;
          #endif
          float camDist = length(p - cameraPosition);
          // The pan is 66 m across, so a fade that ended at 48 m left the far half of the
          // drivable surface with no micro grain at all while still paying for the fetch out to
          // the far plane. 70 m covers the pan diagonal; past it the weight is exactly 0 and the
          // texture is not sampled.
          float microFade = 1.0 - smoothstep(6.0, 70.0, camDist);
          float capBlend = ${isCap ? "1.0" : isTower ? "canyonLip" : "0.0"};
          ${canyonWall ? `// Retain broad planes in direct light without faceting the welded rim.
          vec3 plane = normalize(cross(dFdx(p), dFdy(p)));
          float planar = smoothstep(0.36, 0.92, dot(wn, plane));
          wn = normalize(mix(wn, plane, 0.36 * planar * (1.0 - capBlend)));` : ""}
          ${!isCap && !isBasin ? `
          float sandHeight = 3.5 * sin(p.x * 0.16) * cos(p.z * 0.13);
          float sandCover = 1.0 - smoothstep(-135.0, -116.0, p.y + sandHeight);
          ${hasTalus ? `
          // Match the basin projection at the buried toe. Above it, keep the
          // actual slope normal so the fan ridges and foot gullies catch light.
          float talusRelief = smoothstep(-141.0, -132.0, p.y) * (1.0 - smoothstep(-122.0, -108.0, p.y));
          float sandProjection = mix(0.96, 0.28, talusRelief) * sandCover;
          ` : "float sandProjection = 0.82 * sandCover;"}
          wn = normalize(mix(wn, vec3(0.0, 1.0, 0.0), sandProjection));
          ` : ""}

          // True 3-axis triplanar blend weights — eliminates all diagonal cliff & shoulder UV stretching.
          vec3 triW = pow(abs(wn), vec3(4.5));
          triW /= max(triW.x + triW.y + triW.z, 1e-5);

          float strataTilt = p.x * 0.019 + p.z * 0.012 + 0.13 * sin(p.x * 0.038) * cos(p.z * 0.038);
          ${canyonWall ? `strataTilt *= mix(0.22, 1.0, capBlend);` : ""}
          float layer = p.y * 0.155 + strataTilt;
          vec2 triUvX = vec2(p.z * 0.048, layer);
          vec2 triUvZ = vec2(p.x * 0.048, layer);
          vec2 triUvY = vec2(p.x * 0.038 + p.z * 0.009, p.z * 0.038 + p.y * 0.021 + 0.07 * sin(p.x * 0.07));
          ${canyonWall ? `
          // Rising desert convection mirage gated strictly beyond 95 m so foreground stays locked.
          float heatMask = uHeat.y * smoothstep(95.0, 185.0, camDist) * (1.0 - smoothstep(-20.0, 40.0, p.y));
          float heatConv = sin(p.x * 0.14 + uHeat.x * 2.1) * cos(p.y * 0.22 - uHeat.x * 3.2)
            + 0.45 * sin(p.z * 0.19 - p.y * 0.31 + uHeat.x * 2.8);
          vec2 heatWarp = vec2(heatConv * 0.018, heatConv * 0.032) * heatMask;
          triUvX += heatWarp;
          triUvZ += heatWarp;
          ` : ""}

          vec4 sampleX = texture2D(uMacroMap, triUvX);
          vec4 sampleY = texture2D(uMacroMap, triUvY);
          vec4 sampleZ = texture2D(uMacroMap, triUvZ);
          vec3 colX = sandstoneColor(sampleX.a);
          vec3 colY = sandstoneColor(mix(sampleY.a, 0.64, capBlend * 0.58));
          vec3 colZ = sandstoneColor(sampleZ.a);
          vec3 triAlbedo = colX * triW.x + colY * triW.y + colZ * triW.z;

          // Close-up quartz sand micro-detail (RG=normal, B=roughness, A=subtle grain) — zero Voronoi tiling noise.
          // Every consumer below is weighted by microFade, so at 0 the sample is a no-op and the
          // fetch (six dependent ops plus the mip walk, on every far-rock fragment) is skipped.
          vec4 microSample = microFade > 0.0
            ? texture2D(uMicroMap, (p.xz + vec2(p.y * 0.35, -p.y * 0.25)) * 0.56)
            : vec4(0.5, 0.5, 0.5, 0.5);
          float microGrain = mix(1.0, 0.88 + 0.24 * microSample.a, microFade);

          // Continuous Colorado Plateau sedimentary strata: Navajo buff, Wingate vermilion, Kayenta iron ledges.
          float bedding = layer + (1.0 - capBlend) * (0.25 * sin(p.y * 0.112 + p.x * 0.027)
            + 0.18 * cos(p.y * 0.071 - p.z * 0.035));
          float bandA = 0.5 + 0.5 * sin(bedding * 6.28318 * 1.35);
          float bandB = pow(0.5 + 0.5 * cos(layer * 6.28318 * 0.52 + 1.05), 5.0);
          float thinLamina = pow(0.5 + 0.5 * sin(layer * 6.28318 * 3.8 + 0.4), 8.0);
          vec3 strataTint = mix(mix(vec3(0.94, 0.84, 0.77), vec3(0.88, 0.74, 0.66), capBlend),
            vec3(1.06, 0.99, 0.92), bandA);
          strataTint = mix(strataTint, vec3(0.76, 0.53, 0.45), bandB * mix(0.39, 0.56, capBlend));
          strataTint = mix(strataTint, vec3(1.11, 1.05, 0.97), thinLamina * 0.18);

          // Vertical dark manganese/iron-oxide desert varnish curtains streaming down sheer rock faces.
          float steep = 1.0 - smoothstep(0.20, 0.66, abs(wn.y));
          float chuteA = sin(p.x * 0.27 + p.z * 0.23 + 2.3 * sin(p.x * 0.062 - p.z * 0.052));
          float chuteB = cos(p.x * 0.61 - p.z * 0.54 + 1.5 * cos(p.z * 0.11));
          float streakDetail = 0.5 + 0.5 * sin(p.x * 1.35 - p.z * 1.12 + sin(p.y * 0.085) * 0.75);
          float rainRunoff = smoothstep(-28.0, 2.5, p.y) * 0.35 + 0.65;
          float varnish = smoothstep(0.36, 0.92, chuteA * 0.68 + chuteB * 0.32) * streakDetail * steep * rainRunoff;
          ${canyonWall ? `// Break up runoff at bed boundaries on the canyon walls.
          varnish *= mix(0.12, 0.46, bandA);` : ""}
          vec3 varnishTint = mix(vec3(1.0), vec3(0.36, 0.31, 0.35), varnish * 0.76);

          // Pale leached caliche mineral rims along upper cliff breaks & crest shoulders.
          float crestRim = smoothstep(0.35, 0.78, wn.y) * (1.0 - smoothstep(0.78, 0.98, wn.y));
          vec3 mineralRimTint = mix(vec3(1.0), vec3(1.12, 1.07, 0.99), crestRim * 0.34);

          // Undercut overhang crevice occlusion.
          float overhangShade = mix(mix(0.72, 0.60, capBlend), 1.0, smoothstep(-0.42, 0.24, wn.y));

          // Mid-frequency bedding on sheer faces: 2-3 m bands that survive the mip chain, so a
          // wall reads as stacked rock at 10-60 m instead of one airbrushed field. Suppressed on
          // the drivable pan (capBlend), which has its own meso field.
          float faceStrata = pow(0.5 + 0.5 * sin(layer * 6.28318 * 2.1
            + 0.6 * sin(p.x * 0.09 + p.z * 0.07)), 3.0);
          vec3 faceTint = mix(vec3(1.0), vec3(0.84, 0.78, 0.74),
            faceStrata * steep * (1.0 - capBlend) * 0.55);
          vec3 geo = triAlbedo * microGrain * strataTint * varnishTint * mineralRimTint
            * overhangShade * faceTint;
          ${canyonWall ? `// A resistant pale bed over soft iron-rich shale. Match elevations on
          // opposite walls. Use the existing rock samples to interrupt the contact.
          float fault = dot(vec3(sampleX.a, sampleY.a, sampleZ.a), triW) - 0.63;
          // Project the packed sandstone at outcrop scale to break the fine
          // horizontal grain. Oblique axes keep it visible on both wall bearings.
          vec2 outcropUv = vec2(p.x * 0.013 + p.z * 0.017, p.y * 0.018 + p.x * 0.004);
          float outcrop = texture2D(uMacroMap, outcropUv).a - 0.63;
          float bedY = p.y + 2.4 * strataTilt + 3.2 * fault + 7.0 * outcrop;
          float bed = fract((bedY + 5.0 + 1.6 * sin(bedY * 0.16)) / 23.0);
          float shelf = smoothstep(0.49, 0.54, bed) * (1.0 - smoothstep(0.57, 0.76, bed));
          float shale = smoothstep(0.23, 0.39, bed) * (1.0 - smoothstep(0.45, 0.53, bed));
          vec3 mineral = vec3(1.0) + shelf * vec3(0.21, 0.28, 0.32) - shale * vec3(0.14, 0.20, 0.23);
          mineral = mix(vec3(1.0), mineral, smoothstep(-0.12, 0.09, outcrop + 0.05));
          mineral *= clamp(1.0 + outcrop * 1.65, 0.64, 1.28);
          geo *= mix(vec3(1.0), mineral, (1.0 - capBlend) * smoothstep(-133.0, -100.0, p.y));
          // Pale sandstone on exposed shoulders, warmer iron beds below.
          float sunward = smoothstep(-0.12, 0.63, dot(wn, uCliffSun));
          float buff = smoothstep(-0.14, 0.14, outcrop + 0.12 * shelf - 0.09 * shale);
          vec3 cliffTone = mix(vec3(0.87, 0.95, 1.08), vec3(1.08, 1.29, 1.34), sunward);
          cliffTone *= vec3(1.0) + vec3(0.13, 0.25, 0.31) * buff * sunward;
          geo *= mix(vec3(1.0), cliffTone, (1.0 - capBlend) * (1.0 - sandCover));` : ""}
          ${hasTalus ? `
          // Local cliffs only. Hard beds project above soft, recessed seams.
          // Break the ledges with the same mineral field as the parent rock.
          float wallMask = steep * (1.0 - capBlend) * smoothstep(-125.0, -95.0, p.y);
          float contact = bedY + 1.5 * outcrop + 0.65 * fault;
          float ledgePhase = contact * 0.13 + 0.19 * sin(contact * 0.47);
          float lip = fract(ledgePhase + 0.34) - 0.5;
          float aa = min(0.16, fwidth(ledgePhase) * 0.52);
          float undercut = 1.0 - smoothstep(0.014, 0.085 + aa, abs(lip + 0.04));
          float sunEdge = smoothstep(-0.025 - aa, 0.035 + aa, lip)
            * (1.0 - smoothstep(0.065, 0.24, lip));
          float exposure = smoothstep(-0.16, 0.12, outcrop + fault * 0.65);
          float relief = wallMask * (0.33 + 0.67 * exposure) * (1.0 - smoothstep(0.05, 0.16, aa));

          // Two intersecting sets of near-vertical joints. End fractures at
          // bedding changes and fade subpixel seams as the camera pulls back.
          vec2 jointUv = vec2(p.x + 0.43 * p.z, p.z - 0.43 * p.x) * vec2(0.082, 0.064);
          jointUv += 0.17 * sin(jointUv * 2.4 + jointUv.yx)
            + vec2(0.17, -0.13) * (outcrop + 0.32 * fault + 0.042 * p.y);
          vec2 gap = abs(fract(jointUv + 0.5) - 0.5);
          vec2 widthPx = min(fwidth(jointUv), vec2(0.15));
          vec2 fissure = (1.0 - smoothstep(vec2(0.004), vec2(0.035) + widthPx, gap))
            * (1.0 - smoothstep(vec2(0.027), vec2(0.12), widthPx));
          float split = max(fissure.x, fissure.y) * wallMask * (0.25 + 0.75 * shale)
            * (1.0 - 0.85 * shelf) * (0.28 + 0.72 * exposure);
          geo *= mix(vec3(1.0), vec3(1.32, 1.44, 1.54), shelf * wallMask);
          geo *= 1.0 + relief * (0.48 * sunEdge - 0.47 * undercut) - 0.39 * split;
          ` : ""}
          ${hasMineralWash ? `
          // Pale mineral fans collect below resistant beds and taper out across the softer faces.
          float washChannels = smoothstep(0.33, 0.89, chuteB * 0.65 - chuteA * 0.35);
          float washBed = fract(layer * 1.64 + 0.16 * sin(p.x * 0.07 + p.z * 0.09));
          float washFalloff = smoothstep(0.04, 0.22, washBed) * (1.0 - smoothstep(0.27, 0.9, washBed));
          float wash = washChannels * washFalloff * steep * (1.0 - varnish);
          float exposedBed = faceStrata * crestRim * (0.35 + washChannels * 0.65);
          geo *= mix(vec3(1.0), vec3(1.29, 1.31, 1.26), wash * 0.72 + exposedBed * 0.45);
          ` : ""}
          float capTirePolish = 0.0;
          float flank = 0.0;
          ${isCap || isTower ? `
          // Controlled pale caliche mineral rim at the drop-off lip + banked shoulder crests,
          // paired with restrained combat drift-ring & approach tire wear (kept highlight-safe for neon carts).
          float ellipR = length(vec2(p.x / 33.0, p.z / 29.0));
          // The rim polyline is a lobed ellipse, not a pure one: reproduce the cap mesh's
          // width lobe so the crust and the scoured trough land on the actual edge.
          float capAngle = atan(p.z / 29.0, p.x / 33.0);
          float capWidth = 1.0 + 0.035 * cos(4.0 * capAngle + 0.35) + 0.024 * sin(3.0 * capAngle);
          float capR = ellipR / capWidth;
          // Pale caliche crust over the last ~2 m, fronted by a broad wind-scoured red sand
          // apron. North/South the shoulders flatten to y=0, so a low chase camera compresses
          // the last few metres into a sliver: the apron has to be wide to survive that angle,
          // and it pairs with the undercut band for the edge-on view.
          float lipMineral = smoothstep(0.94, 0.972, capR);
          float rimApron = smoothstep(0.72, 0.86, capR) * (1.0 - lipMineral);
          float rimBand = smoothstep(0.83, 0.875, capR) * (1.0 - lipMineral);
          float shoulderCrest = smoothstep(1.35, 3.05, p.y);
          // Meso value structure, not a wash. The 0.4 m micro grain has already mipped out at
          // chase distance, so the pan needs a 7-20 m field to carry it: scoured channels and
          // benches on two octaves plus a 7 m gravel lag. The shipped field moved geo by ±10%
          // and was invisible. Periods stay under ~20 m on purpose: a wider field put one lobe
          // across the whole arena and swung the frame's median 5 luma with the camera.
          float scourChannel = sin(p.x * 0.31 + 1.7 * sin(p.z * 0.19)) * cos(p.z * 0.27 - 0.9 * cos(p.x * 0.14));
          float benchStep = sin(p.z * 0.44 - 0.8 * sin(p.x * 0.21)) * cos(p.x * 0.38 + 0.6 * sin(p.z * 0.33));
          float gravelLag = sin(p.x * 0.92 - p.z * 0.74 + 2.1 * sin(p.z * 0.25)) * cos(p.z * 0.86 + p.x * 0.23);
          float capMottle = scourChannel + 0.52 * benchStep + 0.34 * gravelLag;
          vec3 capRock = triAlbedo * microGrain * (1.0 + capMottle * 0.16);
          // Thin pockets of grit on the shoulder. Keep the bright rim continuous.
          float grit = smoothstep(0.64, 0.81, sampleY.b + 0.16 * gravelLag) * rimApron;
          capRock *= mix(vec3(1.0), vec3(0.86, 0.76, 0.69), grit);
          geo = mix(geo, capRock, smoothstep(0.42, 0.82, wn.y) * 0.94 * capBlend);
          // Where the pan rolls into the banked shoulders the sand cover thins and the bedding
          // planes show. Without this a shoulder reads as a dune under the chase camera — the
          // largest single surface failure in the arena, and the one nobody sees from above.
          flank = smoothstep(0.997, 0.905, wn.y) * capBlend;
          vec3 flankRock = capRock * (1.0 + 0.14 * sin(p.x * 0.34 + p.z * 0.29 + layer * 2.0));
          geo = mix(geo, flankRock * vec3(0.95, 0.91, 0.87), flank * 0.58);
          // Wear network: the combat drift ring, the spawn approach spokes, and a running line
          // along each shoulder crest. capTirePolish peaks at 0.66 (driftRing's coefficient),
          // not 1.0, so the shipped ×0.44 landed a 0.29 mix weight — 2.6% albedo, well under
          // the ~8% threshold where a lane reads at all. ×2.35 puts the drift ring at 0.86
          // (−14% albedo) and a full overlap of all three lanes at 0.79, and the roughness drop
          // remains small so wheel wear reads as compacted dry sand.
          float driftRing = exp(-pow(abs(capR - 0.58) * 5.2, 2.0));
          float approachLane = exp(-pow(min(abs(p.x), abs(p.z)) * 0.20, 2.0)) * (1.0 - smoothstep(7.0, 27.0, length(p.xz)));
          float crestLane = exp(-pow((capR - 0.865) * 11.0, 2.0));
          capTirePolish = clamp(driftRing * 0.66 + approachLane * 0.52 + crestLane * 0.46, 0.0, 1.0) * capBlend;
          geo *= mix(vec3(1.0), vec3(1.11, 1.06, 0.98), shoulderCrest * 0.16 * capBlend);
          geo *= mix(vec3(1.0), vec3(0.78, 0.66, 0.58), rimApron * 0.5 * capBlend);
          geo *= mix(vec3(1.0), vec3(0.66, 0.50, 0.42), rimBand * capBlend);
          geo *= mix(vec3(1.0), vec3(1.28, 1.22, 1.10), lipMineral * capBlend);
          // Sun-polished bare dome at the arena heart — where the sand has been shorn off.
          float capDome = (1.0 - smoothstep(0.20, 0.42, capR)) * capBlend;
          geo = mix(geo, geo * vec3(1.14, 1.09, 1.01), capDome);
          // Rubber-burnished warm darkening in the traffic lanes, so the pale mineral edges frame
          // the arena and the cart still reads against a darker pan (art-direction Rule 5).
          geo *= mix(vec3(1.0), vec3(0.91, 0.88, 0.86), capTirePolish * 2.35);
          ` : ""}
          ${isBasin ? `
          // Blend alluvial canyon floor gently toward top-projected sand & gravel grain.
          geo = mix(geo, colY * microGrain * vec3(0.98, 0.95, 0.92), 0.52);
          geo *= vec3(1.01, 1.16, 1.24);
          ` : ""}
          ${!isCap && !isBasin ? `
          // Let sand and small debris cover the foot of each rock face, following
          // the same color variation and grain as the alluvial floor.
          float sandShade = 0.96 + 0.08 * sin(p.x * 0.04 + p.z * 0.075);
          // Match the basin's 0xc48962 pigment and sun tint across the mesh boundary.
          vec3 sandPigment = vec3(0.552, 0.250, 0.122) * vec3(1.01, 1.16, 1.24) * sandShade;
          vec3 sandGrain = colY * microGrain * vec3(0.98, 0.95, 0.92);
          diffuseColor.rgb = mix(diffuseColor.rgb * geo, sandPigment * mix(geo, sandGrain, 0.52), sandCover);
          ` : "diffuseColor.rgb *= geo;"}
          ${isCap ? `
          float rim_n=texture2D(uMicroMap,p.xz*.39+p.y*.12).r;
          float rim_h=p.y*.88+dot(p.xz,vec2(.19,.077))+.24*sin(p.z*.54+p.x*.35)+.08*sin(p.x*1.7)+.08*(rim_n-.5);
          float rim_patch=.5+.5*sin(p.x*.51+sin(p.z*.6)*1.7+p.z*.27);
          rim_h+=.11*sin(p.x*.77+p.z*.9)+.043*sin(p.z*2.2-p.x*1.33);
          float rim_vein=abs(fract(rim_h)-.5);
          float rim_fade=1.-smoothstep(.04,.36,fwidth(rim_h));
          float rim_edge=(1.-smoothstep(.01,.055,rim_vein))*rim_fade;
          float rim_bed=sin(rim_h*6.283)+.4*sin(rim_h*18.85);
          vec3 rim_tint=vec3(.96,.89,.81)+vec3(.065,.097,.11)*rim_bed*rim_fade+
            vec3(.24,.34,.4)*rim_edge*rim_patch+vec3((rim_n-.5)*.58)*(1.-smoothstep(5.,24.,camDist));
          diffuseColor.rgb*=mix(vec3(1.),rim_tint,(1.-smoothstep(38.,140.,camDist)));
          ` : ""}
          ${canyonWall ? `
          // Follow existing shelf heights. Vary runoff with vertical fractures.
          float rim_trace=dot(p.xz,vec2(.84,.57))+.06*p.y+fault*.32;
          vec2 rim_face=vec2(rim_trace,bedY);
          float rim_rough=texture2D(uMicroMap,rim_face*.053).r-.5;
          float rim_streak=texture2D(uMacroMap,rim_face*vec2(.027,.002)).r;
          float rim_warp=texture2D(uMicroMap,rim_face*vec2(.013,.002)).r;
          float rim_wash=smoothstep(.26,.79,.48*rim_streak+.52*rim_warp+.15*rim_rough);
          float seamHeight=bedY+.8*outcrop+.36*rim_rough;
          float rim_phase=seamHeight*.203+.13*sin(seamHeight*.73);
          float rim_seam=fract(rim_phase)-.5;
          float rim_cutoff=1.-smoothstep(.12,.38,fwidth(rim_phase));
          float rim_shade=exp(-abs(rim_seam+.055)*17.)*rim_cutoff;
          float rim_light=exp(-abs(rim_seam-.04)*12.)*rim_cutoff;
          float rim_joints=abs(sin(rim_trace*.32+rim_warp*2.1+rim_streak*.5+rim_rough*.14));
          float rim_split=(1.-smoothstep(.02,.13+fwidth(rim_trace),rim_joints))*(1.-smoothstep(.25,1.,fwidth(rim_trace)));
          vec3 rim_oxide=mix(vec3(1.19,1.04,.93),vec3(.55,.44,.51),rim_wash*(.48+.45*shale));
          rim_oxide*=1.+.38*rim_light-.41*rim_shade-.24*rim_split+.48*rim_rough;
          rim_oxide+=vec3(.12,.18,.21)*shelf;
          diffuseColor.rgb*=mix(vec3(1.),rim_oxide,(1.-capBlend)*(1.-sandCover));
          ` : ""}
        `)
          .replace("#include <roughnessmap_fragment>", isRoad ? `
          float roughnessFactor = clamp(roughness * (0.90 + 0.20 * roadSample.a), 0.5, 0.99);
          ` : `
          float roughnessFactor = roughness;
          float triRough = dot(vec3(sampleX.b, sampleY.b, sampleZ.b), triW);
          // Micro-silica sparkle up close, satin mineral sheen on desert varnish, and rubber polish in tire lanes.
          float microRough = mix(1.0, 0.78 + 0.36 * microSample.b, microFade * 0.75);
          // Dry sandstone scatters the midday sun. Keep mineral and tire wear
          // variation without stacking three smooth layers over the crest.
          float grainRough = mix(0.98, triRough * microRough, ${opts.detailedDeck ? "0.72" : "0.42"});
          float minRough = ${canyonWall ? "mix(0.76, 0.82, smoothstep(160.0, 260.0, camDist))" : opts.detailedDeck ? "0.61" : "0.76"};
          roughnessFactor = clamp(roughness * grainRough - varnish * 0.065
            - capTirePolish * ${opts.detailedDeck ? "0.21" : "0.055"} + flank * 0.04, minRough, 0.99);
        `)
          .replace("#include <normal_fragment_maps>", isRoad ? "#include <normal_fragment_maps>" : `
          vec2 nX = sampleX.xy * 2.0 - 1.0;
          vec2 nY = sampleY.xy * 2.0 - 1.0;
          vec2 nZ = sampleZ.xy * 2.0 - 1.0;
          // The micro map carries regular eolian ripples; over the near-planar pan at a grazing
          // chase angle they read as corduroy, so the drivable surface takes less of it (the
          // −0.62*capBlend above) and leans on the 4-12 m field instead. The 4-12 m field is
          // nY, and the shipped ×0.26 cut *that* to a quarter on the cap while the cliff kept
          // its full 125%: the pan lost the macro relief the shoulder break depends on. At 0.72
          // the pan keeps it — still damped against the cliff, never flat.
          vec2 microN = (microSample.xy * 2.0 - 1.0) * (0.52 * microFade * (1.0 - 0.62 * capBlend));
          nY *= mix(1.0, 0.72, capBlend);
          nY += microN;
          nX += microN * 0.45;
          nZ += microN * 0.45;
          // Whiteout world-space triplanar normal perturbation transformed cleanly into view space.
          vec3 worldPerturb = vec3(
            nY.x * triW.y + nZ.x * triW.z,
            nX.y * triW.x + nZ.y * triW.z,
            nX.x * triW.x + nY.y * triW.y
          ) * ${isTower ? "mix(uRockNormalScale, 1.0, capBlend)" : "uRockNormalScale"};
          ${hasTalus ? `
          worldPerturb.y += relief * (0.48 * sunEdge - 0.24 * undercut);
          worldPerturb *= 1.0 - 0.82 * talusRelief;` : ""}
          worldPerturb -= wn * dot(wn, worldPerturb);
          vec3 triWorldN = normalize(wn + worldPerturb);
          normal = normalize((viewMatrix * vec4(triWorldN, 0.0)).xyz);
        `);
    };
    return material;
  }

  // Expose fine sandstone grain between the burnished cart paths.
  floor.material = weather(floor.material, {
    isCap: true, detailedDeck: ctx.detailedDeck, normalScale: ctx.detailedDeck ? 1.28 : 1.0,
  });
  butteCliff.material = weather(butteCliff.material, { isTower: true, normalScale: 1.25 });
  basin.material = weather(basin.material, { isBasin: true, normalScale: 0.75 });

  function material(color, roughness = 0.94) {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
    extras.push(m);
    return m;
  }

  const wingateRed = new THREE.Color(0xc67855);
  const navajoBuff = new THREE.Color(0xe0a57c);
  const chinleVar = new THREE.Color(0xb1674c);
  let formationMaterial = material(0xffffff, 0.93);
  formationMaterial.vertexColors = true;
  formationMaterial = weather(formationMaterial, { normalScale: 1.2, hasTalus: true, hasMineralWash: true });

  /** @type {THREE.BufferGeometry[]} */
  const staticFormations = [];

  function place(geo, mat, x = 0, y = 0, z = 0) {
    ensureWorldUvs(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    root.add(m);
    ownedGeometries.push(geo);
    return m;
  }

  // Keep landmark lookups independent of how the sandstone is batched.
  function formationAnchor(x, y, z, bounds) {
    const anchor = new THREE.Object3D();
    anchor.position.set(x, y, z);
    anchor.userData.bounds = bounds;
    root.add(anchor);
    return anchor;
  }

  // Preserve the placement seed for landmarks and foliage after the rim
  // columns were absorbed into the tower mesh (three random samples per column).
  for (let i = 0; i < Math.ceil(rim.length / 2) * 3; i++) rand();

  // ===== 2. Midground Orientation Landmarks (Unique Moab Formations) =====
  function routeMargin(x, z) {
    return Math.max(riverX(z) - 12 - x, x - (roadX(z) + 6));
  }

  // Helper builds stratified angular pedestals/spires with faceted flutes and flared bases.
  function buildFormation(x, y, z, profile, opts = {}) {
    const sides = opts.sides ?? 16;
    const stretchX = opts.stretchX ?? 1;
    const stretchZ = opts.stretchZ ?? 1;
    const rotY = opts.rotY ?? 0;
    const phase = opts.phase ?? rand() * 6.28;
    const tiltX = opts.tiltX ?? 0;
    const flute = opts.flute ?? 0.08;
    const tint = opts.tint ?? wingateRed;
    const toe = y === BASIN_Y && profile[0][0] === 0;
    const apron = [[-2.2, 1], [0.75, 0.76], [3.3, 0.49], [7.2, 0.20], [12.5, 0]];
    const baseRadius = profile[0][1];
    const crestHeight = profile[profile.length - 1][0];
    const crestDepth = opts.crestDepth ?? 14;
    // Split tall, uninterrupted faces at the same sediment contact as the
    // shader. Keep the existing row phases at the foot and landmark anchors.
    const source = toe ? [...apron.map(([h]) => [h, baseRadius]), ...profile.slice(1)] : profile;
    const rows = [];
    for (const [index, [h, rad]] of source.entries()) {
      const bed = toe ? Math.max(0, index - apron.length + 1) : index;
      if (index > 0) {
        const [prevH, prevR] = source[index - 1];
        const ledge = 23 * Math.round((y + (prevH + h) / 2 - 7) / 23) + 7 - y;
        if (ledge > prevH + 6 && ledge < h - 6 && ledge > 20) {
          const t = (ledge - prevH) / (h - prevH);
          const width = THREE.MathUtils.lerp(prevR, rad, t);
          rows.push([ledge - 2, width - Math.min(2.5, width * 0.11), bed - 1 + t],
            [ledge, width, bed - 1 + t]);
        }
      }
      rows.push([h, rad, bed]);
    }
    const cosRot = Math.cos(rotY);
    const sinRot = Math.sin(rotY);
    const pts = [];
    const colors = [];
    const idx = [];
    const pigment = new THREE.Color();
    for (let j = 0; j < rows.length; j++) {
      const [h, rad, bed] = rows[j];
      const isApron = toe && j < apron.length;
      pigment.copy(tint);
      if (opts.upperTint) {
        const [from, to, upperTint] = opts.upperTint;
        pigment.lerp(upperTint, THREE.MathUtils.smoothstep(h, from, to));
      }
      // Recess a few columns across multiple beds. Keep the feet, cap and
      // activity anchors at their authored positions.
      const face = THREE.MathUtils.smoothstep(h, 13, 36)
        * (1 - THREE.MathUtils.smoothstep(h, crestHeight - 19, crestHeight));
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides;
        const split = THREE.MathUtils.smoothstep(Math.cos(3 * a + phase)
          + 0.48 * Math.sin(7 * a - phase), 0.32, 1.12);
        const joint = split * face;
        const facet = 1 - 0.14 * joint
          + flute * 1.15 * Math.abs(Math.sin(a * 2.5 + phase))
          + flute * 0.75 * Math.cos(a * 5 - bed * 0.18 + phase)
          - flute * 0.55;
        const localX = Math.cos(a) * stretchX;
        const localZ = Math.sin(a) * stretchZ;
        let r = rad * facet + (opts.radiusRelief?.(h, a) ?? 0);
        let py = opts.driveDeck && h === crestHeight ? h : h + 0.22 * Math.sin(a * 3 + phase);
        if (isApron) {
          const dirX = localX * cosRot + localZ * sinRot;
          const dirZ = -localX * sinRot + localZ * cosRot;
          const fan = Math.sin(a * 3 + phase + 0.29 * Math.sin(a * 5 - phase));
          const runnel = THREE.MathUtils.smoothstep(Math.cos(a * 7 - phase), 0.63, 0.98);
          const lobe = 0.74 + 0.29 * fan - 0.20 * runnel;
          const reach = Math.min(baseRadius * 0.43 * lobe,
            Math.max(0, routeMargin(x + dirX * r, z + dirZ * r)) * 0.70 / Math.hypot(dirX, dirZ));
          r += reach * apron[j][1];
          const groundX = x + dirX * r;
          const groundZ = z + dirZ * r;
          const open = THREE.MathUtils.smoothstep(routeMargin(groundX, groundZ), 0, 15);
          const relief = (0.95 * fan - 1.15 * runnel) * apron[j][1] * (1 - apron[j][1]);
          py = sampleBasinHeight(groundX, groundZ) - BASIN_Y
            + THREE.MathUtils.lerp(Math.min(-1.8, h), py + relief, open);
        }
        const px = r * localX + h * tiltX;
        const pz = r * localZ;
        if (opts.crestRelief) {
          py += opts.crestRelief(px, pz) * THREE.MathUtils.smoothstep(h, crestHeight - crestDepth, crestHeight);
        }
        pts.push(px, py, pz);
        const shade = 1 - 0.23 * joint;
        colors.push(pigment.r * shade, pigment.g * shade, pigment.b * shade);
        if (j > 0) {
          const k = j * sides + i;
          const n = j * sides + ((i + 1) % sides);
          idx.push(k - sides, k, n, k - sides, n, n - sides);
        }
      }
    }
    const start = (rows.length - 1) * sides;
    if (opts.buildTop) {
      opts.buildTop(pts, colors, idx, start, sides);
    } else {
      for (let i = 1; i < sides - 1; i++) idx.push(start, start + i + 1, start + i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(idx);
    geo.rotateY(rotY);
    geo.computeVertexNormals();
    ensureWorldUvs(geo, 0.04);
    geo.computeBoundingBox();
    const anchor = formationAnchor(x, y, z, geo.boundingBox.clone());
    geo.translate(x, y, z);
    staticFormations.push(geo);
    return anchor;
  }

  // The arch grows out of the mesa's cap. Its first and last rings are
  // shared with the cap triangulation so neither pier intersects a separate slab.
  const archX = 150;
  const archZ = -124;
  const archDeck = 145;
  const archDeckTint = new THREE.Color(0xd09368);
  const { lerp, smoothstep } = THREE.MathUtils;
  const crestRelief = (x, z) => 0.05 * x - 0.067 * z
    + 0.72 * Math.sin(x * 0.17 + z * 0.11) + 0.35 * Math.sin(z * 0.24 - x * 0.08);
  // Recess the soft beds on the canyon-facing side. The harder ledge above
  // projects unevenly, with a wider shoulder below the arch's heavy heel.
  const archRadiusRelief = (height, angle) => {
    const ledge = smoothstep(height, 113, 136);
    const alcove = smoothstep(height, 122, 134) * (1 - smoothstep(height, 136, 142));
    const canyonFace = smoothstep(Math.sin(angle), 0.35, 0.92);
    const fracturedEdge = 1.35 * Math.sin(angle * 2 + 0.55) + 0.82 * Math.cos(angle * 5 - 0.8);
    return ledge * fracturedEdge - 1.65 * alcove * canyonFace;
  };
  const arch = buildFormation(archX, BASIN_Y, archZ, [
    [0, 44], [24, 39], [49, 33], [58, 34], [83, 29], [93, 30],
    [113, 27], [122, 26.7], [126, 27.2], [132, 26.2], [136, 25.9],
    [139.5, 27.1], [142, 28.5], [143.5, 28.9], [archDeck, 28.4],
  ], {
    stretchX: 1.18, stretchZ: 0.73, rotY: -0.58, sides: 32, flute: 0.08,
    upperTint: [128, archDeck, archDeckTint],
    crestRelief, radiusRelief: archRadiusRelief, buildTop: buildArchTop,
  });
  arch.name = "slickrock-hero-arch";

  function buildArchTop(positions, colors, indices, rimStart, rimCount) {
    const spanSteps = 52;
    const ringSize = 20;
    const firstPier = positions.length / 3;
    const spine = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-18.2, 0, -1.8), new THREE.Vector3(-16.9, 5.3, -2.8),
      new THREE.Vector3(-15, 14.2, -3.8), new THREE.Vector3(-11, 23.3, -4.3),
      new THREE.Vector3(-4.6, 26.5, -2.6), new THREE.Vector3(4.9, 23.9, 0.8),
      new THREE.Vector3(12.9, 20.2, 3.6), new THREE.Vector3(16.5, 12.5, 5.3),
      new THREE.Vector3(18, 5.3, 5.5), new THREE.Vector3(18.8, 0, 4.3),
    ]);
    const normal = new THREE.Vector3();
    const across = new THREE.Vector3();
    const vertical = new THREE.Vector3();
    const pigment = new THREE.Color();
    for (let row = 0; row <= spanSteps; row++) {
      const t = row / spanSteps;
      const center = spine.getPoint(t);
      const tangent = spine.getTangent(t);
      const endDistance = Math.min(t, 1 - t);
      // Lay each root ring flat against the mesa and turn into the arch above it.
      tangent.lerp(vertical.set(0, t < 0.5 ? 1 : -1, 0), 1 - smoothstep(endDistance, 0, 0.16)).normalize();
      normal.set(-tangent.y, tangent.x, 0).normalize();
      across.crossVectors(tangent, normal).normalize();
      const heel = (1 - t) ** 4;
      const toe = t ** 9;
      const foot = 1 - smoothstep(endDistance, 0, 0.14);
      const buttress = Math.exp(-(((t - 0.24) / 0.12) ** 2));
      const width = 2.05 + 7.6 * heel + 3.8 * toe + 1.45 * buttress + 0.32 * Math.sin(t * 20);
      const thickness = 2.25 + 6.2 * heel + 3.7 * toe + 0.86 * buttress + 0.43 * Math.cos(t * 11);
      for (let i = 0; i < ringSize; i++) {
        const a = i * Math.PI * 2 / ringSize;
        const seam = smoothstep(Math.cos(35 * t + 0.8 * Math.sin(a * 2)), 0.56, 0.97) * (1 - foot);
        const facet = 1 + 0.10 * Math.cos(a * 3 + t * 8) + 0.065 * Math.sin(a * 5 - t * 6) - 0.14 * seam;
        const crown = smoothstep(t, 0.29, 0.43) * (1 - smoothstep(t, 0.58, 0.74));
        const outerEdge = smoothstep(Math.cos(a), 0.18, 0.82);
        const along = Math.cos(a) * width * facet * lerp(1, 0.56, crown * outerEdge);
        const depth = Math.sin(a) * thickness * facet;
        const px = center.x + normal.x * along + across.x * depth;
        const pz = center.z + across.z * depth;
        const py = archDeck + center.y + normal.y * along + across.y * depth + crestRelief(px, pz) * foot;
        positions.push(px, py, pz);
        pigment.copy(archDeckTint).lerp(navajoBuff, smoothstep(center.y, 0, 20) * 0.68).multiplyScalar(1 - 0.22 * seam);
        colors.push(pigment.r, pigment.g, pigment.b);
        if (row > 0) {
          const current = firstPier + row * ringSize + i;
          const next = firstPier + row * ringSize + (i + 1) % ringSize;
          indices.push(current - ringSize, next, current, current - ringSize, next - ringSize, next);
        }
      }
    }

    const lastPier = firstPier + spanSteps * ringSize;
    joinCap(positions, indices, rimStart, rimCount, [[firstPier, ringSize], [lastPier, ringSize]]);
  }

  // A shared outline gives the deck and each root the same normals, erosion
  // midpoints and baked sun values on both sides of every edge.
  function joinCap(positions, indices, rimStart, rimCount, roots, shortenEdges = false) {
    const deckVertices = [];
    function outline(start, count) {
      return Array.from({ length: count }, (_, i) => {
        const vertex = start + i;
        deckVertices.push(vertex);
        return new THREE.Vector2(positions[vertex * 3], positions[vertex * 3 + 2]);
      });
    }
    const rim = outline(rimStart, rimCount);
    const holes = roots.map(([start, count]) => outline(start, count));
    const points = [...rim, ...holes.flat()];
    const cross = (a, b, c) => (points[b].x - points[a].x) * (points[c].y - points[a].y)
      - (points[b].y - points[a].y) * (points[c].x - points[a].x);
    const faces = THREE.ShapeUtils.triangulateShape(rim, holes);
    if (shortenEdges) shortenCapDiagonals(points, faces, cross);
    for (const [a, b, c] of faces) {
      if (cross(a, b, c) < 0) indices.push(deckVertices[a], deckVertices[b], deckVertices[c]);
      else indices.push(deckVertices[a], deckVertices[c], deckVertices[b]);
    }
  }

  // Long, thin triangles between parallel roots form dark creases after
  // displacement. Flip only interior diagonals of convex pairs. Each flip
  // reduces total edge length and leaves every boundary edge intact.
  function shortenCapDiagonals(points, faces, cross) {
    const edges = new Map();
    let flipped;
    do {
      flipped = false;
      edges.clear();
      for (const face of faces) {
        for (let i = 0; i < 3; i++) {
          const a = face[i], b = face[(i + 1) % 3], c = face[(i + 2) % 3];
          const neighbor = edges.get(b * points.length + a);
          if (!neighbor) {
            edges.set(a * points.length + b, face);
            continue;
          }
          const d = neighbor[(neighbor.indexOf(a) + 1) % 3];
          if (points[c].distanceToSquared(points[d]) >= points[a].distanceToSquared(points[b])) continue;
          if (cross(c, a, d) <= 0 || cross(d, b, c) <= 0) continue;
          face.splice(0, 3, c, a, d);
          neighbor.splice(0, 3, d, b, c);
          flipped = true;
          break;
        }
        if (flipped) break;
      }
    } while (flipped);
  }

  // NW Landmark: a continuous eroded neck carries the wider slab.
  // Favor one overhang and a sloping cap; the softer neck erodes faster on the opposite face.
  const balancedRadiusRelief = (height, angle) => {
    const cap = THREE.MathUtils.smoothstep(height, 154, 164);
    const shoulder = THREE.MathUtils.smoothstep(height, 110, 147) * (1 - cap);
    return cap * (3.5 * Math.cos(angle - 0.56) + 1.3 * Math.cos(3 * angle + 0.5))
      + shoulder * (1.65 * Math.cos(2 * angle - 0.54));
  };
  const balancedRock = buildFormation(-122, BASIN_Y, -106, [
    [0, 50], [26, 39], [51, 31], [54, 32.4], [60, 33], [89, 24], [92, 24.3], [98, 25],
    [124, 16], [134, 13.1], [138, 12.8], [143, 10.6], [149, 6.0],
    [153, 3.5], [156, 2.7], [158, 4.2], [161, 9.0], [164, 11.4],
    [166, 11.7], [170, 10.2], [171, 8.1], [171.5, 6.0],
  ], {
    stretchX: 1.27, stretchZ: 0.82, rotY: 0.7, tiltX: 0.027, sides: 16, flute: 0.11,
    upperTint: [153, 168, navajoBuff], radiusRelief: balancedRadiusRelief, crestDepth: 14,
    crestRelief: (x, z) => THREE.MathUtils.clamp(-x * 0.28 + z * 0.18, -4, 4),
  });
  balancedRock.name = "slickrock-balanced-rock";
  // Former neck and head each took a random phase from the shared seed.
  rand();
  rand();

  // SW landmark. The four fins rise from the same indexed surface as the bench.
  const finAngle = 0.46;
  const finDeck = 132;
  const finInset = 1.5;
  const finOrigin = finDeck - finInset;
  const finX = -128, finZ = 76;
  const finSpecs = [
    { along: -10, across: -15, length: 24, thick: 3.4, height: 21, rear: 5, front: 9 },
    { along: -2, across: -4.5, length: 32, thick: 4.1, height: 30, rear: 9, front: 10 },
    { along: 6, across: 6.0, length: 28, thick: 3.8, height: 26, rear: 8, front: 9 },
    { along: 13, across: 15.5, length: 20, thick: 3.0, height: 18, rear: 9, front: 5 },
  ];
  const finBench = buildFormation(finX, BASIN_Y, finZ, [
    [0, 66], [26, 54], [54, 44], [58, 46], [92, 34], [98, 36], [128, 28], [finDeck, 30],
  ], { stretchX: 1.32, stretchZ: 0.84, rotY: finAngle, tint: wingateRed, sides: 18, buildTop: buildFinTop });
  finBench.name = "slickrock-fins-bench";

  function buildFinTop(positions, colors, indices, rimStart, rimCount) {
    const roots = finSpecs.map((spec, fi) => buildSandstoneFin(positions, colors, indices, spec, fi));
    joinCap(positions, indices, rimStart, rimCount, roots, true);
  }

  function buildSandstoneFin(xyz, colors, idx, spec, fi) {
    const { along, across, length, thick, height, rear, front } = spec;
    const centerZ = across * 0.78;
    const seedOffset = fi * 1.9 + 0.7;
    const tint = wingateRed.clone().lerp(navajoBuff, fi % 2 ? 0.22 : 0.08);
    const pigment = new THREE.Color();
    const bounds = new THREE.Box3();
    const point = new THREE.Vector3();
    const rotation = new THREE.Matrix4().makeRotationY(finAngle);
    const first = xyz.length / 3;
    const segL = 12;
    const rows = [0, 0.08, 0.18, 0.30, 0.34, 0.50, 0.64, 0.68, 0.83, 0.92, 1];
    const ring = segL * 2;
    const rise = 0.29 * (rows[2] * height - finInset);
    for (let r = 0; r < rows.length; r++) {
      const vt = rows[r];
      const foot = 1 - smoothstep(vt, 0, 0.34);
      pigment.copy(wingateRed).lerp(tint, 1 - foot);
      const ledge = vt === 0.34 || vt === 0.68 ? 0.11 : 0;
      const halfThick = thick * (0.55 + 1.22 * foot * foot - 0.18 * vt + ledge + 0.06 * Math.sin(vt * 7 + seedOffset));
      // Per-row lateral step plus a wobble along the blade: a blade milled from two flat sheets
      // reads as an extrusion at 20-40 m, which is exactly the distance these are framed at.
      const halfLen = length * (0.52 - 0.14 * Math.pow(vt, 1.8)) * (1 + 0.045 * Math.sin(r * 2.3 + seedOffset));
      for (let side = 0; side < 2; side++) {
        const sSign = side === 0 ? -1 : 1;
        for (let i = 0; i < segL; i++) {
          const u = (i / (segL - 1)) * 2 - 1;
          const alongBlade = side === 0 ? u : -u;
          let xLoc, yLoc, zLoc;
          if (r < 2) {
            // Spread the feet along the bedding. The two outer flanks have
            // room to fan out. Keep a shallow channel between adjacent fins.
            const outer = side === 0 ? fi === 0 : fi === finSpecs.length - 1;
            const width = outer ? thick * (r === 0 ? 1.8 : 1.21) : (r === 0 ? 3.6 : Math.min(3.46, thick));
            const run = alongBlade < 0 ? rear : front;
            const ripple = Math.sin(5 * u + seedOffset);
            const reach = r === 0 ? 1 : 0.42;
            const skew = (r === 0 ? 1.12 : 0.9) * u ** 4;
            xLoc = alongBlade * (length * 0.52 + run * reach) + sSign * (skew + 0.4 * ripple);
            const rounding = 1 - (r === 0 ? 0.32 : 0.04) * u ** 10;
            zLoc = sSign * (width * rounding + (outer ? 0.18 : 0.04) * ripple);
            // Ease up to the first unchanged layer of the blade.
            yLoc = finInset + (r === 0 ? 0.11 * ripple : rise + 0.24 * ripple);
          } else {
            xLoc = alongBlade * halfLen;
            // Angular crest notches at the top row, straight horizontal ledges below.
            const crestNotch = vt > 0.78
              ? (1.8 * Math.sin(u * 4.5 + seedOffset) + 1.2 * Math.cos(u * 8.2 - seedOffset)) * (vt - 0.78) * 4.5
              : 0;
            const endDrop = vt > 0.7 ? -Math.pow(Math.abs(u), 2.4) * height * 0.22 : 0;
            const lean = thick * vt * vt * (0.28 * Math.sin(u * 3.7 + seedOffset));
            const split = smoothstep(Math.cos(xLoc * 1.1 + seedOffset + vt), 0.4, 0.96);
            zLoc = lean + sSign * halfThick * (0.96 + 0.16 * Math.sin(u * 5 + vt + seedOffset)
              - 0.31 * split * (1 - foot));
            yLoc = vt * height + crestNotch + endDrop;
          }
          xyz.push(along + xLoc, finOrigin + yLoc, centerZ + zLoc);
          colors.push(pigment.r, pigment.g, pigment.b);
          bounds.expandByPoint(point.set(xLoc, yLoc, zLoc).applyMatrix4(rotation));
        }
      }
      if (r === 1 || r === 2) {
        // The widening toes can extend past several vertices along a blade.
        // Triangulate the intervening slope in plan so it never folds back.
        const start = first + r * ring;
        joinCap(xyz, idx, start - ring, ring, [[start, ring]], true);
      } else if (r > 2) {
        for (let k = 0; k < ring; k++) {
          const cur = first + r * ring + k;
          const nxt = first + r * ring + ((k + 1) % ring);
          idx.push(cur - ring, cur, nxt, cur - ring, nxt, nxt - ring);
        }
      }
    }
    // Cap narrow jagged fin crest.
    const topStart = first + (rows.length - 1) * ring;
    for (let i = 0; i < segL - 1; i++) {
      const f0 = topStart + i;
      const f1 = topStart + i + 1;
      const b0 = topStart + (ring - 1 - i);
      const b1 = topStart + (ring - 2 - i);
      idx.push(f0, b0, f1, f1, b0, b1);
    }
    point.set(along, finOrigin, centerZ).applyMatrix4(rotation);
    const anchor = formationAnchor(finX + point.x, BASIN_Y + point.y, finZ + point.z, bounds);
    anchor.name = `slickrock-fin-${fi}`;
    return [first, ring];
  }

  // SE Landmark: the spire rises from the same surface as the BASE jump ledge.
  const seSpire = buildFormation(176, BASIN_Y, 68, [
    [0, 44], [28, 36], [58, 29], [64, 30], [96, 23], [102, 24],
    [127, 18.8], [130, 18], [130.3, 14.4], [132, 12.8], [139, 9.7],
    [147.5, 8.4], [153.5, 8.8], [161.5, 7.2], [168.5, 7.4],
    [172.5, 6.5], [173.5, 5.0],
  ], { stretchX: 1.06, stretchZ: 0.9, rotY: 0.28, upperTint: [126, 151, navajoBuff], sides: 10, flute: 0.14 });
  seSpire.name = "slickrock-castleton-spire";
  rand(); // Keep the phases of the following west gorge formations.

  // West Flank Gorge Turrets: flat-topped tabular Wingate spurs framing approaches cleanly.
  const westFinN = buildFormation(-90, BASIN_Y, -44, [
    [0, 38], [32, 29], [64, 23], [70, 24], [106, 18], [112, 19], [126, 12.8], [131, 14.5], [133, 12.8],
  ], { stretchX: 1.0, stretchZ: 0.72, rotY: 0.25, upperTint: [126, 133, navajoBuff], sides: 8, flute: 0.15 });
  westFinN.name = "slickrock-west-window-n";

  const westFinS = buildFormation(-96, BASIN_Y, 44, [
    [0, 40], [34, 30], [68, 23], [74, 24], [108, 17], [114, 18], [128, 11.6], [131, 13.5], [133, 11.8],
  ], { stretchX: 0.96, stretchZ: 0.64, rotY: -0.18, upperTint: [128, 133, navajoBuff], sides: 8, flute: 0.15 });
  westFinS.name = "slickrock-west-window-s";

  // The two foreground sandstone benches frame the highline across the west gorge.
  const highline = createCanyonHighline(
    new THREE.Vector3(-102, -5.35, 37.5),
    new THREE.Vector3(-92, -5.35, -36.5),
  );
  root.add(highline.webbing, highline.walker);
  ownedGeometries.push(highline.webbing.geometry, highline.walker.geometry);
  extras.push(highline.webbing.material, highline.walker.material);

  // ===== 3. Moab Daytime Sky Dome + Sun Halo + Drifting Clouds =====
  // Outputs linear RGB so EffectComposer's OutputPass applies ACES + sRGB once (zero bloom blowout).
  const skyMat = webGpuTsl?.createSlickrockSkyTsl
    ? webGpuTsl.createSlickrockSkyTsl(sunDirection)
    : new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    uniforms: {
      drift: { value: 0 },
      cloudStrength: { value: 1 },
      sunDir: { value: sunDirection },
    },
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = position;
        vec3 camRay = mat3(viewMatrix) * position;
        gl_Position = projectionMatrix * vec4(camRay, 1.0);
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: `
      varying vec3 vRay;
      uniform float drift;
      uniform float cloudStrength;
      uniform vec3 sunDir;
      ${DESERT_SKY_GRADIENT}

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float cloudFbm(vec2 p) {
        return 0.50 * noise(p) + 0.27 * noise(p * 2.13) + 0.15 * noise(p * 4.37) + 0.08 * noise(p * 8.71);
      }

      // A few distant updrafts behind the original drifting cloud layers.
      float puff(vec2 p, vec2 center, vec2 radius) {
        vec2 v = (p - center) / radius;
        return exp2(-dot(v, v));
      }

      vec3 addTower(vec3 sky, vec3 ray, vec2 axis, float height, float lean, float pixel) {
        if (dot(ray.xz, axis) < 0.72 || ray.y <= 0.0 || ray.y > 0.60) return sky;
        vec2 across = vec2(-axis.y, axis.x);
        vec2 p = vec2(dot(ray.xz, across) + 0.028 * sin(drift), ray.y / height);
        p.x -= lean * (p.y - 0.15);
        vec2 uv = p * 12.0 + axis * 17.0 + vec2(drift * 0.23, 0.0);
        // Fade fine detail before its features shrink below two pixels.
        float grain = (noise(uv * 3.0) - 0.5) * (1.0 - smoothstep(0.28, 0.50, pixel * 36.0 / height));
        float fine = (noise(uv * 6.5) - 0.5) * (1.0 - smoothstep(0.28, 0.50, pixel * 78.0 / height));
        float vapor = noise(uv) - 0.5;
        float folds = noise(uv * 2.1) - 0.5;
        vec2 q = p + vec2(vapor, folds) * 0.048;
        float mass = puff(q, vec2(0.0, 0.105), vec2(0.29, 0.052))
          + puff(q, vec2(-0.085, 0.18), vec2(0.090, 0.079))
          + puff(q, vec2(0.012, 0.265), vec2(0.088, 0.105))
          + puff(q, vec2(0.155, 0.155), vec2(0.069, 0.074));
        float density = mass + vapor * 0.40 + folds * 0.26 + grain * 0.28 + fine * 0.15;
        float alpha = smoothstep(0.44, 0.80, density) * smoothstep(0.035, 0.12, ray.y);
        float lit = smoothstep(0.085, 0.36, q.y + 0.14 * vapor + 0.10 * folds + 0.075 * grain + 0.045 * fine
          + 0.26 * q.x * dot(across, sunDir.xz));
        vec3 light = mix(vec3(0.35, 0.40, 0.50), vec3(1.18, 1.15, 1.10), lit);
        return mix(sky, light, alpha * 0.91 * smoothstep(0.72, 0.84, dot(ray.xz, axis)));
      }

      void main() {
        vec3 d = normalize(vRay);
        float h = max(d.y, 0.0);

        vec3 skyCol = desertSkyGradient(d);
        float pixel = max(length(dFdx(d)), length(dFdy(d)));
        skyCol = addTower(skyCol, d, vec2(-0.96, 0.28), 0.89, 0.29, pixel);
        skyCol = addTower(skyCol, d, vec2(-0.80, -0.60), 0.55, -0.36, pixel);
        skyCol = addTower(skyCol, d, vec2(0.80, 0.60), 1.12, -0.20, pixel);
        skyCol = addTower(skyCol, d, vec2(0.28, -0.96), 0.72, 0.12, pixel);

        // Drifting desert cumulus clouds with warm lit tops & soft slate-blue bellies (below bloom cutoff).
        if (cloudStrength > 0.01 && d.y > 0.01) {
          vec2 uv = d.xz / (h + 0.14) * 1.42 + vec2(drift, drift * 0.24);
          vec2 cirrusUv = vec2(uv.x * 0.8 + uv.y * 0.37, uv.y * 5.4) + vec2(2.7, -4.8);
          float cirrus = smoothstep(0.60, 0.84, cloudFbm(cirrusUv));
          skyCol = mix(skyCol, vec3(0.66, 0.70, 0.73), cirrus * smoothstep(0.10, 0.38, h) * 0.28 * cloudStrength);
          float vapor = cloudFbm(uv);
          float detail = cloudFbm(uv * 2.4 + vec2(4.2, -1.9));
          float density = smoothstep(0.52, 0.72, vapor * 0.84 + detail * 0.16);
          float horizonFade = smoothstep(0.02, 0.18, h);
          vec3 cloudShadow = vec3(0.36, 0.42, 0.50);
          vec3 cloudLit = vec3(0.68, 0.66, 0.63);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.53, 0.74, vapor));
          skyCol = mix(skyCol, cloudCol, density * horizonFade * 0.85 * cloudStrength);
        }

        // Warm aureole with a tight inner ring, then the disc itself. The disc is 0.53° across —
        // the real solar diameter, ~8.7 px at this fov — so the smoothstep sits at
        // cos(0.265°) = 0.9999893 on the limb and cos(0.174°) = 0.9999954 inside it. The shipped
        // 0.9994 / 0.99988 pair drew it 1.78° across, and a near-neutral +0.30 over a blue sky
        // summed to a cyan blob (B/R 1.51). The core now adds a warm 1.35/0.98/0.55 (B/R 0.41),
        // so the sum lands warm and ACES rolls it to a warm white instead of clipping flat.
        float sunDot = max(dot(d, sunDir), 0.0);
        float mie = 0.05 * pow(sunDot, 9.0) + 0.14 * pow(sunDot, 90.0) + 0.10 * pow(sunDot, 380.0);
        skyCol += vec3(0.80, 0.62, 0.40) * mie;
        skyCol += vec3(1.35, 0.98, 0.55) * smoothstep(0.9999893, 0.9999954, sunDot);

        // Beyond the far plane, stagger three sun-bleached mesas along
        // the river. The foreground basin hides their lower slopes.
        if (abs(d.z) > 0.44 && d.y < 0.14) {
          float bearing = d.x / abs(d.z) + 4.0 * sign(d.z);
          float mask = smoothstep(0.44, 0.63, abs(d.z));
          for (int i = 0; i < 3; i++) {
            float tier = float(i);
            float x = bearing * (6.0 + tier * 2.2) + tier * 37.0;
            float beds = noise(vec2(x, 1.0));
            float ridge = smoothstep(0.38,0.58,beds) * 0.048
                        + 0.026 * beds + 0.009 * noise(vec2(x*5.0,4.0));
            float h = d.y + cameraPosition.y / (1700.0 - 510.0*tier)
                    + 0.048 + tier*0.067 - ridge;
            vec3 tint = mix(vec3(0.51,0.39,0.34), vec3(0.43,0.22,0.115), tier*0.5);
            tint += 0.055 * smoothstep(-0.04,0.0,h) + 0.025 * sin(320.0*h + beds);
            tint = mix(tint, skyCol, 0.53 - tier*0.17);
            skyCol = mix(skyCol, tint, mask * (1.0 - smoothstep(-0.002,0.002,h)));
          }
        }
        gl_FragColor = vec4(skyCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  extras.push(skyMat);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
  dome.name = "slickrock-sky-dome";
  dome.scale.setScalar(545);
  dome.frustumCulled = false;
  // Render after opaque canyon geometry so early-Z rejects occluded sky fragments.
  dome.renderOrder = 1;
  root.add(dome);
  ownedGeometries.push(dome.geometry);

  // ===== 4. Terrain Ring Builder =====
  const c = new THREE.Color();
  function terrainRing(segments, rows, sample, mat, opts = {}) {
    const startA = opts.startAngle ?? 0;
    const endA = opts.endAngle ?? Math.PI * 2;
    const closed = opts.closed !== false;
    const xyz = [];
    const rgb = [];
    const uvs = [];
    const idx = [];
    const snowAmt = [];
    const snowRgb = [];
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < segments; i++) {
        const frac = closed ? i / segments : i / Math.max(1, segments - 1);
        const angle = startA + frac * (endA - startA);
        const [radius, height, color, extra] = sample(angle, row);
        const x = radius * Math.cos(angle);
        const z = radius * Math.sin(angle);
        xyz.push(x, height, z);
        rgb.push(color.r, color.g, color.b);
        if (extra) {
          snowAmt.push(extra.snow);
          snowRgb.push(extra.snowColor.r, extra.snowColor.g, extra.snowColor.b);
        }
        if (opts.normalizedUVs) uvs.push(frac, row / (rows - 1));
        else uvs.push(angle * 4, row * 0.45);
        if (row > 0 && (closed || i < segments - 1)) {
          const here = row * segments + i;
          const next = row * segments + ((i + 1) % segments);
          idx.push(here - segments, next, here, here - segments, next - segments, next);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    if (snowAmt.length) {
      geo.setAttribute("snow", new THREE.Float32BufferAttribute(snowAmt, 1));
      geo.setAttribute("snowCol", new THREE.Float32BufferAttribute(snowRgb, 3));
    }
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return place(geo, mat, 0, 0, 0);
  }

  // ===== 5. Connected Red Rock Canyon Escarpment + Wash + Behind-Butte + Open West =====
  let scarpMat = material(0xffffff, 0.94);
  scarpMat.vertexColors = true;
  scarpMat.side = THREE.DoubleSide;
  scarpMat = weather(scarpMat, { normalScale: 1.25, hasTalus: true });
  let innerScarpMat = material(0xffffff, 0.94);
  innerScarpMat.vertexColors = true;
  innerScarpMat.side = THREE.DoubleSide;
  innerScarpMat = weather(innerScarpMat, { normalScale: 1.25, hasTalus: true });

  // Multi-tier Colorado Plateau escarpment profile: Chinle talus -> vertical Wingate cliff -> Kayenta cap.
  const scarpProfile = [
    [-142, -73, 0xc48962],
    [-139, -58, 0xc48962],
    [-136, -48, 0xbc805c],
    [-131, -40, 0xb9825c],
    [-124, -34, 0xb67b58],
    [-112, -29, 0xb07558],
    [-82, -14, 0xba7c5c],
    [-70, -4, 0xad6045],
    [-66, -6, 0xca8058],
    [-43, -3, 0xbc6948],
    [-32, -3, 0xc37651],
    [-28, 3, 0xe29664],
    [-20, 4, 0xa45c44],
    [-18, 2, 0xce845a],
    [-7, 1, 0xb97150],
    [-5, 4, 0x98563e],
    [-2, 2, 0xda9669],
    [1, 4, 0xdca075],
    [2, 12, 0xc78962],
    [3, 28, 0xbd8461],
    [2, 54, 0xb07c5c],
  ];

  // Escarpment angle helper: distance along circle wrapped to [-PI, PI].
  const angDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  function routeClearance(angle, radius, padding = 0) {
    const x = radius * Math.cos(angle);
    const z = radius * Math.sin(angle);
    const west = riverX(z) - 15;
    const east = roadX(z) + 15;
    return 1 - THREE.MathUtils.smoothstep(Math.max(west - x, x - east) - padding, 0, 26);
  }

  const archAngle = Math.atan2(archZ, archX);
  const fanRunout = [1, 0.98, 0.82, 0.62, 0.39, 0.15];
  const fanRelief = [0, 0.8, 2.7, 4.3, 4.6, 2.5];
  // A closed noise field per scale. Sample each at the same bearing through
  // all beds so the buttresses and drainage cuts run down the whole wall.
  const wallRand = makeRng(811);
  function wallField(count) {
    const values = Array.from({ length: count }, () => wallRand() * 2 - 1);
    return (angle) => {
      const position = angle * count / (2 * Math.PI);
      const i = Math.floor(position);
      return THREE.MathUtils.lerp(values[i % count], values[(i + 1) % count],
        THREE.MathUtils.smoothstep(position - i, 0, 1));
    };
  }
  const buttress = wallField(31);
  const flute = wallField(93);
  const fracture = wallField(171);
  const innerEscarpment = terrainRing(384, scarpProfile.length, (a, row) => {
    const [baseY, dr, col] = scarpProfile[row];

    // Canyon wash gap around ESE (azimuth +0.68) drops cliff into a terraced desert wash.
    const wash = Math.exp(-((angDelta(a, 0.68) / 0.18) ** 2));
    // Western canyon-country opening lowers rim mesas so distant western desert reads wide open.
    const westOpen = Math.exp(-((angDelta(a, Math.PI) / 0.72) ** 2));

    const gapDrop = Math.min(1, wash * 0.83 + westOpen * 0.60);

    // Angular mesa headlands & indented side-canyon alcoves.
    const headland = 16 * Math.sin(a * 3 + 0.5) + 9 * Math.cos(a * 5 - 0.8) + 4 * Math.sin(a * 11 + 0.2);
    const alcove = 12 * Math.pow(0.5 + 0.5 * Math.cos(a * 6 + 0.4 * Math.sin(a * 2)), 4);
    const spur = buttress(a);
    const rib = flute(a);
    const joint = fracture(a);
    const cut = THREE.MathUtils.smoothstep(rib + 0.35 * joint, 0.24, 0.88);
    const relief = THREE.MathUtils.smoothstep(baseY, -112, -74) * (1 - gapDrop);
    // Cut back the wall behind each river bend to expose a second cliff line.
    const bend = angDelta(a, a < Math.PI ? 1.60 : -1.74);
    const ravine = 1 - THREE.MathUtils.smoothstep(Math.abs(bend), 0.036, bend > 0 ? 0.065 : 0.10);
    // A continuous sandstone shoulder above the southeast wash. Suppress
    // narrow flutes here so the sun catches bedding instead of vertical fins.
    const shoulder = 1 - THREE.MathUtils.smoothstep(Math.abs(angDelta(a, 1.13)), 0.27, 0.43);
    const ribs = relief * THREE.MathUtils.lerp(
      18 * spur + 6 * rib + 2 * joint + 8 * cut + 39 * ravine,
      1.6 * Math.sin(14 * a), shoulder);

    // Flat-topped canyonlands mesa plateaus with crisp shoulder breaks rather than rounded hills.
    const p1 = THREE.MathUtils.smoothstep(Math.sin(a * 2 - 0.3), -0.15, 0.22);
    const p2 = THREE.MathUtils.smoothstep(Math.cos(a * 4 + 0.8), 0.15, 0.42);
    const notch = THREE.MathUtils.smoothstep(Math.sin(a * 5 + 0.3), 0.55, 0.88);
    // Water cuts back along the recesses in the wall, leaving tall fins
    // between side canyons. Keep a low saddle behind the arch opening.
    const breach = smoothstep(spur + 0.32 * rib, 0.12, 0.76);
    const saddle = 1 - smoothstep(Math.abs(angDelta(a, archAngle)), 0.07, 0.23);
    const brokenCap = (9 * Math.round(spur) + 3 * cut + 1.8 * joint
      + 18 * breach + 9 * cut * breach) * (1 - shoulder)
      + (a < Math.PI ? 23 : 34) * ravine + 18 * saddle;
    const mesaCap = 5 + 9 * p1 + 6 * p2 - 12 * notch;

    const riseFrac = THREE.MathUtils.smoothstep(baseY, -142, -14);
    // Keep the lower beds nearly level under a notch.
    let height = baseY + mesaCap * riseFrac - brokenCap * relief * THREE.MathUtils.smoothstep(baseY, -70, 0);
    height = THREE.MathUtils.lerp(height, baseY < -137 ? baseY : -137 + 16 * riseFrac, gapDrop);

    // Leave an alcove behind the arch mesa so the surrounding wall does not cut through it.
    const archAlcove = 37 * Math.exp(-((angDelta(a, archAngle) / 0.24) ** 2));
    const aboveTalus = THREE.MathUtils.smoothstep(baseY, -137, -82);
    const apron = 5.5 * Math.sin(a * 14 + 0.6) + 2.6 * Math.cos(a * 29 - 0.5);
    const fanAngle = a + 0.044 * Math.sin(a * 7 + 0.3) + 0.019 * Math.cos(a * 17 - 0.4);
    const fan = THREE.MathUtils.smoothstep(Math.cos(fanAngle * 13 + 0.95), -0.65, 0.89);
    const fanLength = 8 + 11 * (0.5 + 0.5 * Math.sin(a * 6 - 0.6));
    const runnel = THREE.MathUtils.smoothstep(Math.cos(fanAngle * 13 + 3.6), 0.42, 0.95);
    const fanOffset = (fanLength * fan - 3.4 * runnel) * (fanRunout[row] ?? 0);
    const wallRadius = 205 + headland + alcove + dr + wash * 42 + westOpen * 35
      + archAlcove * aboveTalus + apron * (1 - aboveTalus) - fanOffset;
    const shelf = 207 + dr + 5 * Math.cos(7*a) + 0.8 * Math.sin(22*a);
    const radius = THREE.MathUtils.lerp(wallRadius, shelf, shoulder * aboveTalus)
      + ribs * (1 - routeClearance(a, wallRadius));
    c.setHex(col).multiplyScalar(0.97 + 0.06 * Math.sin(a * 37 + row * 0.4)
      - relief * (0.17 * cut + 0.07 * rib) * (1 - shoulder));
    if (row < fanRunout.length) {
      const x = radius * Math.cos(a);
      const z = radius * Math.sin(a);
      const ground = sampleBasinHeight(x, z);
      // The last fan tier rejoins the wall. Fade the ground
      // offset there so the unchanged next row keeps its original height.
      const footGround = THREE.MathUtils.lerp(BASIN_Y, ground, row === 5 ? 0.5 : 1);
      const aboveGround = height - BASIN_Y + (fan - 0.77 * runnel) * fanRelief[row];
      const clear = THREE.MathUtils.smoothstep(routeMargin(x, z), 1, 26);
      return [radius, footGround + THREE.MathUtils.lerp(-3, row === 0 ? -3 : aboveGround, clear), c];
    }
    // Allow for triangles spanning the bend between adjacent cliff columns.
    // The cap extends far behind the face. Clipping each row separately
    // folded the cap down the river bend into a vertical, striped curtain.
    // Lower the whole stack together on this bank, including the back rows.
    let clearance = routeClearance(a, radius, 5);
    if (shoulder > 0 && a < 1.23) {
      const bank = 1 - THREE.MathUtils.smoothstep(a, 1.06, 1.23);
      const cutback = THREE.MathUtils.smoothstep(a, 0.68, 0.88);
      clearance = THREE.MathUtils.lerp(clearance, Math.max(clearance, cutback), shoulder * bank);
    }
    return [radius, THREE.MathUtils.lerp(height, BASIN_Y - 4, clearance), c];
  }, innerScarpMat);
  innerEscarpment.name = "slickrock-canyon-escarpment";

  // Distant freestanding flat-topped red-rock butte visible straight through the SE wash gap!
  const washButte = buildFormation(200, BASIN_Y, 172, [
    [0, 56], [28, 46], [62, 38], [68, 40], [104, 32], [110, 34],
    [142, 28], [150, 29], [158, 26], [160, 23],
  ], { driveDeck: true, stretchX: 1.24, stretchZ: 0.8, rotY: -0.4, tint: wingateRed, sides: 10, flute: 0.14 });
  washButte.name = "slickrock-distant-wash-butte";

  // Continue the last escarpment row into closed ranks of benches and rolling badlands.
  // The shared crest vertices eliminate the seam, including where the river cuts through.
  const heightsEast = [-147, -136, -119, -102, -62, -30, -12, 2, 10, 12, 9];
  const heightsWest = [-147, -137, -122, -108, -74, -44, -26, -16, -10, -8, -11];
  const rimRadii = [292, 310, 323, 330, 338, 344, 350, 358, 370, 388, 410];
  // Normalize farEastRim albedo to the Wingate/Navajo palette (modulated by bed height,
  // not radial distance) so aerial perspective owns depth separation cleanly.
  const rimColors = [0xc48962, 0xc0825d, 0xbc7d59, 0xb87552, 0xc37651, 0xc97b54, 0xd48b60, 0xc57d57, 0xd69669, 0xd29166, 0xc78962];
  // Only two badlands tiers survive, because the rest of them were past the far plane: a row's
  // radius runs baseRadius + up to 42 m of ring wave, and the camera can stand ~40 m off the
  // arena centre, so 497 m is the last stop that still rasterises inside 600 m. The 552-1320 m
  // rows (~25% of this grid's rows) were uploaded, skinned by the vertex shader and never drawn.
  const desertProfile = [
    [464, 4, 0xc48c68], [497, -6, 0xbc8260],
  ];
  const farEastRim = terrainRing(256, rimRadii.length + desertProfile.length, (a, row) => {
    const westFrac = 0.5 + 0.5 * Math.cos(a - Math.PI);
    const wave = 10 * Math.sin(a * 7 + 0.5) + 4.5 * Math.cos(a * 17);
    if (row >= rimRadii.length) {
      const [baseRadius, baseHeight, color] = desertProfile[row - rimRadii.length];
      const radius = baseRadius + wave * 1.7 + 18 * Math.cos(a * 5 - baseRadius * 0.012);
      const z = radius * Math.sin(a);
      const folds = 11 * Math.sin(a * 9 + baseRadius * 0.018)
        + 5 * Math.cos(a * 19 - baseRadius * 0.012);
      const routeFade = 1 - THREE.MathUtils.smoothstep(Math.abs(z), routeEndZ - 25, routeEndZ + 40);
      const height = THREE.MathUtils.lerp(baseHeight + folds, BASIN_Y - 5, routeClearance(a, radius) * routeFade);
      c.setHex(color).multiplyScalar(0.95 + 0.06 * Math.sin(a * 23 + baseRadius * 0.021));
      return [radius, height, c];
    }

    const mesa = 11 * smoothstep(Math.sin(a * 6 + 0.5), 0.15, 0.48)
      + 9 * smoothstep(buttress(a + 1.1), 0.26, 0.65);
    const baseY = THREE.MathUtils.lerp(heightsEast[row], heightsWest[row], westFrac);
    const backWall = 0.62 + 0.38 * THREE.MathUtils.smoothstep(Math.abs(Math.sin(a)), 0.68, 0.90);
    const fold = backWall * (13 * buttress(a + 0.39) + 6 * flute(a + 0.39));
    const radius = rimRadii[row] + wave + westFrac * 14 + fold * (1 - THREE.MathUtils.smoothstep(row, 8, 10));
    const height = baseY + (row >= 7 ? mesa * (1 - 0.55 * westFrac) - fold * 0.7
      - 24 * (1 - smoothstep(Math.abs(angDelta(a, archAngle)), 0.1, 0.21)) : 0);
    const southeastView = Math.exp(-((angDelta(a, 0.86) / 0.19) ** 2)) * 0.62;
    const westernView = Math.exp(-((angDelta(a, 3.14) / 0.23) ** 2)) * 0.36;
    const lowered = THREE.MathUtils.lerp(height, -55, (southeastView + westernView) * THREE.MathUtils.smoothstep(height, -90, -8));
    c.setHex(rimColors[row]).multiplyScalar(0.95 + 0.06 * Math.sin(a * 23));
    return [radius, THREE.MathUtils.lerp(lowered, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, scarpMat, { closed: true });
  farEastRim.name = "slickrock-far-east-escarpment";

  // Western benches grade into the broken plateau rim behind the canyon openings.
  const westMesas = [
    { x: -275, z: -150, rx: 62, rz: 40, topY: 15, rot: 0.35 },
    { x: -305, z: -20, rx: 74, rz: 46, topY: 11, rot: -0.18 },
    { x: -290, z: 125, rx: 68, rz: 46, topY: 20, rot: 0.52 },
    { x: -225, z: 230, rx: 58, rz: 38, topY: 13, rot: -0.45 },
    { x: -220, z: -230, rx: 56, rz: 38, topY: 17, rot: 0.22 },
  ];
  for (const [mi, m] of westMesas.entries()) {
    const h = m.topY - BASIN_Y;
    const mesa = buildFormation(m.x, BASIN_Y, m.z, [
      [0, m.rx * 1.38],
      [h * 0.28, m.rx * 1.2],
      [h * 0.54, m.rx * 1.04],
      [h * 0.60, m.rx * 1.06],
      [h * 0.81, m.rx * 0.93],
      [h * 0.89, m.rx * 0.84],
      [h * 0.91, m.rx * 0.92],
      [h * 0.97, m.rx * 0.88],
      [h, m.rx * 0.85],
    ], {
      stretchX: 1.0,
      stretchZ: m.rz / m.rx,
      rotY: m.rot,
      driveDeck: true,
      // Keep the jeep deck level. Cut the softer bed back below the pale cap.
      tint: wingateRed,
      upperTint: [h * 0.89, h * 0.97, navajoBuff],
      radiusRelief: (height, angle) => {
        const recess = Math.max(0, 1 - Math.abs(height / h - 0.89) / 0.02);
        return -m.rx * recess * (0.05 + 0.04 * Math.cos(3 * angle + mi));
      },
      sides: 10,
      flute: 0.14,
    });
    mesa.name = `slickrock-west-mesa-${mi}`;
  }

  // Far western desert plateau terraces behind westMesas (12-row Chinle -> Wingate -> Kayenta rhythm).
  const farWestHorizon = terrainRing(140, 12, (a, row) => {
    const endFade = Math.min(
      THREE.MathUtils.smoothstep(a, 1.55, 1.95),
      1 - THREE.MathUtils.smoothstep(a, 4.35, 4.78),
    );
    const heights = [-144, -132, -112, -88, -62, -44, -30, -18, -10, -4, 0, 2];
    const radii = [416, 424, 432, 438, 444, 450, 456, 464, 472, 482, 492, 504];
    const cols = [0xc08562, 0xb97d5b, 0xb67756, 0xbd7855, 0xc67c56, 0xb96d4c, 0xce835b, 0xc47953, 0xd69368, 0xcf8e66, 0xd89c74, 0xc98f6b];
    const bench = smoothstep(Math.sin(a * 5.4 + 0.1) + 0.28 * Math.sin(a * 14.0 - 0.5), -0.45, 0.42);
    const cuts = smoothstep(Math.cos(a * 8.0 - 0.4 + 0.22 * Math.sin(a * 17.0)), 0.64, 0.98);
    const mesaStep = (12 + 14 * bench - (10 + 14 * bench) * cuts) * smoothstep(row, 4, 9);
    const spur = buttress(a + 0.72);
    const wave = 14 * Math.cos(a * 6 - 0.4) + 4 * Math.sin(a * 19) + 19 * cuts + 10 * spur;
    const y = lerp(-50, heights[row] + mesaStep - 11 * Math.round(spur) * smoothstep(row, 4, 9), endFade);
    c.setHex(cols[row]).multiplyScalar(0.96 + 0.05 * Math.cos(a * 31));
    const radius = radii[row] + wave;
    return [radius, THREE.MathUtils.lerp(y, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, scarpMat, { startAngle: 1.55, endAngle: 4.78, closed: false });
  farWestHorizon.name = "slickrock-west-canyon-horizon";

  // Shorter spurs cut across the foot of the canyon. Keep the arch window,
  // highline, road and river open. The exposed stacks have narrow necks,
  // broad detached caps or a dipping blade of sandstone along the joint.
  const spurRand = makeRng(12471);
  const BLADE = 1, STACK = 2;
  for (const [x, z, top, width, yaw, crownType] of [
    [-52, -153, 17, 25, 0.26, BLADE], [-25, -161, -10, 16, -0.4, STACK],
    [33, -145, -21, 14, 0.40], [165, -51, 4, 20, 1.14, STACK],
    [172, -23, -24, 16, 0.9], [159, 118, -23, 19, 1.46],
    [42, 156, 9, 19, -0.7, BLADE], [19, 167, -18, 14, -0.55, BLADE],
    [-74, 139, -20, 32, 0.52], [-175, 28, -28, 30, 1.42, BLADE],
    [-185, -12, -10, 21, -1.25, STACK], [-161, -76, -14, 19, 0.4, BLADE],
    // Staggered S-curve framing spurs on North/South river-side canyons (strictly outside
    // routeClearance / riverX / roadX) so looking down the canyons reveals layered bends.
    [riverX(-385) - 52, -385, -4, 24, 0.28],
    [roadX(-465) + 54, -465, 6, 26, -0.35],
    [roadX(385) + 52, 385, -2, 24, -0.26],
    [riverX(465) - 54, 465, 8, 26, 0.34],
  ]) {
    const h = top - BASIN_Y;
    const lean = spurRand() * 0.18 - 0.09;
    const crown = 0.26 + 0.42 * spurRand();
    const shoulder = h * (0.41 + 0.31 * spurRand());
    const slope = spurRand() * 0.38 - 0.19;
    const blade = crownType === BLADE;
    const crownRows = crownType === STACK
      ? [[h - 29, width * .43], [h - 12, width * .34], [h - 8, width * .48], [h, width * .33]]
      : blade
        ? [[h - 24, width * .73], [h - 6, width * .8], [h, width * .62]]
        : [[h - 11, width * crown], [h - 7, width * (crown + 0.06)], [h, width * crown * 0.89]];
    buildFormation(x, BASIN_Y, z, [
      [0, width * 1.24], [24, width], [shoulder, width * 0.78],
      [shoulder + 4, width * 0.82], ...crownRows,
    ], {
      sides: 11, stretchZ: 0.55 + 0.32 * spurRand(), rotY: yaw, phase: spurRand() * 6.28,
      flute: 0.18, tiltX: lean, upperTint: [h - 8, h, navajoBuff],
      crestDepth: blade ? 38 : 20,
      crestRelief: (u, v) => u * slope + v * lean - (blade ? 14 : 2.5) * smoothstep(u, -width * .16, width * .28),
    });
  }

  // Keep a separate seed for the profiles and one shared phase draw per site
  // so foliage and ambient traffic retain their layouts.
  const silhouetteRand = makeRng(90210);
  for (const [i, [x, z, baseY, height, radius, yaw]] of [
    [237, 356, -45, 59, 44, 0.4], [311, 363, -52, 74, 39, -0.2],
    [287, 412, -41, 63, 23, -0.44], [255, 443, -45, 50, 15, 0.35],
    [-414, -75, -49, 73, 46, -0.25], [-458, 60, -48, 85, 31, 0.4],
    [-462, 147, -42, 67, 29, 0.14],
  ].entries()) {
    const shape = distantSilhouette(i, { height, radius, rand: silhouetteRand });
    buildFormation(x, baseY, z, shape.rows, {
      stretchZ: shape.stretchZ, rotY: yaw, tint: navajoBuff, sides: 14,
      flute: shape.flute, crestRelief: shape.crestRelief, crestDepth: height * 0.35, phase: rand() * 6.28,
    });
  }

  // Low mesas across the openings give the washes and river corridors a layered horizon.
  //
  // This is the outermost tier, so the 600 m far plane is a hard bound rather than a hint: a
  // site only draws if hypot(x, z) + its own footprint stays inside 560 m, which leaves 40 m
  // for a chase camera standing off the arena centre. Authored at 582-756 m, ten of the eleven
  // sat entirely behind the plane and the eleventh was cut in half by it. Each site is pulled
  // in by the similarity scale below — position and radius together, crest height untouched,
  // so every silhouette keeps the skyline it was authored for instead of sinking behind the
  // 410 m rim ring. 1.4256 = the pedestal's widest row (1.32 r) times the +8% per-site jitter.
  for (const [i, [x, z, top, radius, yaw]] of [
    [416, 407, 35, 78, 0.42], [525, 365, 21, 48, -0.26],
    [496, 497, 30, 59, 0.73], [297, 555, 16, 65, -0.27],
    [43, 716, 4, 69, 0.27], [-87, 751, 27, 97, -0.3],
    [-50, -721, 22, 76, -0.46], [232, -687, 12, 61, 0.49],
    [-596, -123, 32, 81, -0.22], [-680, 68, 20, 88, 0.48],
    [-583, 230, 43, 67, 0.23],
  ].entries()) {
    const pullIn = Math.min(1, 560 / (Math.hypot(x, z) + radius * 1.4256));
    const height = top - BASIN_Y;
    const shape = distantSilhouette(i + 1, { height, radius: radius * pullIn, rand: silhouetteRand });
    buildFormation(x * pullIn, BASIN_Y, z * pullIn, shape.rows, {
      stretchZ: shape.stretchZ, rotY: yaw, tint: navajoBuff, sides: 16,
      flute: shape.flute, crestRelief: shape.crestRelief, crestDepth: height * 0.35, phase: rand() * 6.28,
    });
  }

  // Carry the formation colors on the vertices so all sandstone draws together.
  const mergedFormations = mergeGeometries(staticFormations, false);
  for (const geometry of staticFormations) geometry.dispose();
  const formations = place(mergedFormations, formationMaterial);
  formations.name = "slickrock-formations";

  // ===== 6. La Sal Mountains — Cohesive One-Side Alpine Cluster (East / ENE Only) =====
  // Radial shell 418..524 m stays strictly BEHIND farEastRim (410 m) AND strictly INSIDE cam.far (600 m)!
  // Single-channel RedFormat rock/snow grain texture cuts VRAM by 75% (1.33 MB vs 5.33 MB).
  const alpineSize = 1024;
  const alpinePixels = new Uint8Array(alpineSize * alpineSize);
  const hash2 = (ix, iy, seed) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  // Periodic value noise: u,v in [0,1) tile seamlessly at integer frequencies fx,fy.
  const tileNoise = (u, v, fx, fy, seed) => {
    const x = u * fx;
    const y = v * fy;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = hash2(x0 % fx, y0 % fy, seed);
    const b = hash2((x0 + 1) % fx, y0 % fy, seed);
    const c2 = hash2(x0 % fx, (y0 + 1) % fy, seed);
    const d = hash2((x0 + 1) % fx, (y0 + 1) % fy, seed);
    return a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d) * sx * sy;
  };
  const tileFbm = (u, v, fx, fy, seed) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let o = 0; o < 5; o++) {
      sum += amp * tileNoise(u, v, fx << o, fy << o, seed + o);
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
  for (let y = 0; y < alpineSize; y++) {
    const v = y / alpineSize;
    for (let x = 0; x < alpineSize; x++) {
      const u = x / alpineSize;
      // Warp the long gullies in both directions so the snow breaks across ribs.
      const warp = 0.09 * (tileFbm(u, v, 4, 5, 91) - 0.5);
      const gully = tileFbm(1 + u + warp, v, 12, 4, 11);
      const fractured = tileFbm(u, 1 + v - warp, 33, 25, 23);
      const scree = tileFbm(u, v, 128, 128, 47);
      const exposed = smoothstep(gully * 0.72 + fractured * 0.28, 0.42, 0.63);
      const value = Math.round(250 - 68 * exposed - 24 * fractured - 14 * scree);
      alpinePixels[y * alpineSize + x] = Math.max(0, Math.min(255, value));
    }
  }
  const alpineDetail = new THREE.DataTexture(alpinePixels, alpineSize, alpineSize, THREE.RedFormat);
  alpineDetail.wrapS = alpineDetail.wrapT = THREE.RepeatWrapping;
  alpineDetail.generateMipmaps = true;
  alpineDetail.magFilter = THREE.LinearFilter;
  alpineDetail.minFilter = THREE.LinearMipmapLinearFilter;
  alpineDetail.anisotropy = 16;
  alpineDetail.colorSpace = THREE.NoColorSpace;
  alpineDetail.needsUpdate = true;
  ownedTextures.push(alpineDetail);

  const alpineMatRaw = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.FrontSide,
    fog: false,
  });
  let alpineMat;
  if (webGpuTsl?.createSlickrockAlpineTsl) {
    alpineMat = webGpuTsl.createSlickrockAlpineTsl(alpineMatRaw, { alpineDetail, sunDirection });
    alpineMatRaw.dispose();
    extras.push(alpineMat);
  } else {
    alpineMat = alpineMatRaw;
    alpineMat.defines = { USE_UV: "", SLICKROCK_ALPINE_SCREE: 1 };
    extras.push(alpineMat);
    // The snow / timber line is resolved per pixel: vertices carry a coarse snow amount,
    // and the fine rock grain texture breaks the edge into ragged patches and streaks.
    alpineMat.customProgramCacheKey = () => `slickrock-alpine-aerial-${alpineMat.defines.SLICKROCK_ALPINE_SCREE}`;
    alpineMat.onBeforeCompile = (shader) => {
    shader.uniforms.uAlpineGrain = { value: alpineDetail };
    shader.uniforms.uSlickrockSun = { value: sunDirection };
    shader.vertexShader = `attribute float snow;
      attribute vec3 snowCol;
      varying float vSnow;
      varying vec3 vSnowCol, canyonPoint, alpineNormal;\n`
      + shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         vSnow = snow;
         vSnowCol = snowCol;
         canyonPoint = (modelMatrix * vec4(position, 1.0)).xyz;
         alpineNormal = mat3(modelMatrix) * normal;`,
      );
    shader.fragmentShader = `uniform sampler2D uAlpineGrain;
      uniform vec3 uSlickrockSun;
      varying float vSnow;
      varying vec3 vSnowCol, canyonPoint, alpineNormal;
      ${AERIAL_PERSPECTIVE}\n`
      + shader.fragmentShader.replace("#include <opaque_fragment>", AERIAL_OUTPUT).replace(
        "#include <color_fragment>",
        `vec2 alpineUv = vUv * vec2(3.0, 1.0);
        float baseGrain = texture2D(uAlpineGrain, alpineUv).r;
        float screeGrain = baseGrain;
        #if SLICKROCK_ALPINE_SCREE
          screeGrain = texture2D(uAlpineGrain, alpineUv * vec2(4.0, 7.0)).r;
        #endif
        float gully = smoothstep(0.65, 0.88, mix(baseGrain, screeGrain, 0.14));
        float band = 4.0 * vSnow * (1.0 - vSnow);
        vec3 localNormal = normalize(alpineNormal);
        float leeSlope = smoothstep(0.12, 0.79, localNormal.y);
        float snowCover = smoothstep(0.21, 0.82,
          vSnow + (gully - 0.49) * (0.31 + band * 0.84) + (leeSlope - 0.5) * band * 0.19);
        snowCover *= mix(0.35 + 0.48 * smoothstep(0.66, 0.99, vSnow), 1.0, gully);
        float sunFacing = smoothstep(-0.29, 0.9, dot(localNormal, uSlickrockSun));
        // Timber folds overlap below the white summits. Keep the original crest.
        float bearing = vUv.x * 68.0;
        float spur = 41.0 + 13.0 * sin(bearing * 0.53) + 8.0 * sin(bearing + 0.3)
          + 15.0 * (baseGrain - 0.7);
        float timber = 1.0 - smoothstep(spur - 4.0, spur + 2.0, canyonPoint.y);
        float fold = smoothstep(0.6, 0.92, baseGrain * 0.68 + screeGrain * 0.32);
        vec3 slate = vColor.rgb * vec3(0.83, 0.95, 1.24) * (0.74 + 0.46 * fold);
        slate = mix(slate, vec3(0.037, 0.088, 0.19) * (0.69 + 0.64 * fold), timber * 0.8);
        vec3 snowLight = vSnowCol * mix(vec3(0.44, 0.56, 0.78), vec3(1.26, 1.18, 1.10), sunFacing);
        diffuseColor.rgb *= mix(slate * (0.56 + 0.58 * sunFacing), snowLight,
          snowCover * (1.0 - 0.87 * timber)) * (0.53 + 0.44 * baseGrain + 0.17 * screeGrain);
        // Keep the valley soft. The shared distance shader already shades the peaks.
        float valleyAir = 1.0 - smoothstep(0.0, 65.0, canyonPoint.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.44, 0.55, 0.66), 0.06 + 0.12 * valleyAir);`,
      );
    };
  }
  // Bearing, height, span and shoulder direction for each summit.
  const laSalPeaks = [
    [-0.68, 65, 0.24, 0.76],
    [-0.44, 91, 0.28, -0.69],
    [-0.15, 124, 0.28, 0.50],
    [0.09, 103, 0.20, -0.38],
    [0.31, 75, 0.27, 0.82],
    [0.48, 48, 0.19, -0.56],
  ];
  const lasalMinA = -1.04;
  const lasalMaxA = 0.68;
  // Blue-slate range with bright snow and blue-shaded snow faces.
  const cFoothill = new THREE.Color(0x617a94);
  const cForest = new THREE.Color(0x2f4459);
  const cRock = new THREE.Color(0x5a708b);
  const cSnowLit = new THREE.Color(0xccd7e4);
  const cHaze = new THREE.Color(0x7f9cbf);

  const laSalRows = 48;
  const laSalMesh = terrainRing(288, laSalRows, (a, row) => {
    const t = row / (laSalRows - 1);
    const sectorEdge = Math.min(
      THREE.MathUtils.smoothstep(a, lasalMinA, lasalMinA + 0.34),
      1 - THREE.MathUtils.smoothstep(a, lasalMaxA - 0.34, lasalMaxA),
    );
    const bent = a + 0.062 * Math.sin(6 * a + 2.0 * t) * (1 - t) + 0.012 * Math.cos(13 * a - 2.5 * t);

    // Broad alpine arête crests + shoulder spurs: angular pyramidal ridges rather than rounded blobs.
    let summit = 0;
    let ridgeWeight = 0;
    for (const [bearing, height, span, shoulder] of laSalPeaks) {
      const d = angDelta(bent, bearing);
      const flank = Math.abs(d) / (span * (1 + 0.37 * shoulder * Math.sign(d)));
      const shape = 0.62 * (flank ** 1.11) + 0.38 * (flank ** 1.85);
      const wMain = height * Math.exp(-2.25 * shape);
      const dShoulder = Math.abs(angDelta(bent, bearing + span * shoulder));
      const wShoulder = height * (0.58 + 0.11 * Math.abs(shoulder))
        * Math.exp(-2.4 * ((dShoulder / (span * 0.62)) ** 1.52));
      const w = Math.max(wMain, wShoulder);
      summit = Math.max(summit, w);
      ridgeWeight += w * 0.22;
    }
    summit = summit * 0.85 + Math.min(88, ridgeWeight) * 0.24;

    // Gentle asymmetric rock ribs & descending shadowed folds.
    const broadRib = 5.4 * (1 - Math.abs(Math.sin(10 * bent + 0.5))) * Math.pow(t, 1.35);
    const fold = 36 * bent + 2.4 * Math.sin(11 * bent + 1.8 * t) + 4.2 * t;
    const spur = smoothstep(Math.cos(fold), -0.52, 0.83);
    const fineRibs = 0.47 * Math.sin(2.3 * fold + 7 * a) + 0.24 * Math.sin(3.7 * fold - 9 * a);
    const midFlankHollow = (1 - spur) * Math.sin(Math.PI * t) * (1 - t * 0.36) * 22;

    // Broad blue foothills rise gently above red rim, dark timber folds climb flanks, snowy arêtes crown summits.
    const rise = THREE.MathUtils.smoothstep(t, 0.0, 0.34);
    const foothillLift = THREE.MathUtils.lerp(0, 56 + 22 * t, rise);
    const ridgeBreaks = Math.pow(t, 1.9) * (5.2 * (spur - 0.5) + 4.4 * fineRibs);
    const peakLift = summit * Math.pow(t, 0.88) + broadRib + ridgeBreaks - midFlankHollow + 2.0 * Math.sin(9 * a + 2 * t);
    const h = -68 + (foothillLift + peakLift) * sectorEdge;

    const snowline = 32 + 11 * Math.sin(14 * bent) + 16 * fineRibs + 18 * spur;
    // Dark rock ribs poke through the lower snowfield; the summit caps stay unbroken.
    const ribBreak = THREE.MathUtils.smoothstep(spur, 0.55, 0.95)
      * (1 - THREE.MathUtils.smoothstep(h, snowline + 14, snowline + 42));
    const snowMask = THREE.MathUtils.smoothstep(h, snowline - 5, snowline + 39) * (1 - 0.6 * ribBreak);

    c.copy(cFoothill)
      .lerp(cForest, THREE.MathUtils.smoothstep(h, 8, 34) * (0.52 + 0.48 * spur))
      .lerp(cRock, THREE.MathUtils.smoothstep(h, 30, 54))
      .lerp(cHaze, 0.38 * (1 - THREE.MathUtils.smoothstep(h, -6, 52)));

    c.multiplyScalar(0.94 + 0.09 * fineRibs);
    return [418 + 106 * t + 6 * Math.sin(9 * a + 2 * t), h, c, { snow: snowMask, snowColor: cSnowLit }];
  }, alpineMat, { startAngle: lasalMinA, endAngle: lasalMaxA, closed: false, normalizedUVs: true });
  laSalMesh.name = "slickrock-lasal-mountains";

  // ===== 7. Graded River Road, Mileposts & Tiny Moving Pickup Truck =====
  const roadY = BASIN_Y + 0.52;
  const { roadGeo, postMatrices } = buildRiverRoad(roadX, routeEndZ, roadY);
  let asphaltMat = material(0xffffff, 0.92);
  asphaltMat.vertexColors = true;
  asphaltMat = weather(asphaltMat, { isRoad: true });
  const asphalt = place(roadGeo, asphaltMat, 0, 0, 0);
  asphalt.name = "slickrock-river-road";

  // Miniature desert pickup truck: merged vertex-colored body (1 draw) + spinning axle pairs (1 draw).
  const truckGroup = new THREE.Group();
  truckGroup.name = "slickrock-pickup-truck";
  // Bake dust into the shared vertex colors. Axle meshes rotate, so their
  // rubber gets an even coating rather than a height gradient.
  const roadDust = new THREE.Color(0xb16a44);
  const paintVertexColor = (geo, hex) => {
    const col = new THREE.Color(hex);
    const count = geo.getAttribute("position").count;
    const arr = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      if (ctx.detailedDeck) {
        const low = 1 - THREE.MathUtils.smoothstep(geo.attributes.position.getY(k), .15, .86);
        col.setHex(hex).lerp(roadDust, hex === 0x151515 || hex === 0xb9b9b4 ? .09 : .23 * low);
      }
      arr[k * 3] = col.r;
      arr[k * 3 + 1] = col.g;
      arr[k * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return geo;
  };
  const truckMergedGeo = buildPickupBody(paintVertexColor);
  const axleWheelL = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8).rotateZ(Math.PI / 2).translate(-0.7, 0, 0);
  const axleWheelR = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8).rotateZ(Math.PI / 2).translate(0.7, 0, 0);
  const axleGeo = mergeGeometries([axleWheelL, axleWheelR], false);
  axleWheelL.dispose();
  axleWheelR.dispose();
  ownedGeometries.push(truckMergedGeo, axleGeo);

  const truckChassisMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.03 });
  extras.push(truckChassisMat);
  const tireMat = material(ctx.detailedDeck ? 0x39271e : 0x18181a, 0.9);
  truckGroup.add(new THREE.Mesh(truckMergedGeo, truckChassisMat));

  const truckWheels = [];
  const truckWheelInst = new THREE.InstancedMesh(axleGeo, tireMat, 2);
  truckWheelInst.name = "slickrock-pickup-wheels";
  truckGroup.add(truckWheelInst);
  for (const wz of [0.95, -0.95]) {
    const axleAnchor = new THREE.Object3D();
    axleAnchor.position.set(0, 0.28, wz);
    truckGroup.add(axleAnchor);
    truckWheels.push(axleAnchor);
  }
  truckGroup.scale.setScalar(1.38);
  root.add(truckGroup);

  // ===== 8. Instanced Vegetation (Upper-Ledge Junipers, Riparian Cottonwoods, Talus) =====
  const stones = [];
  const juniperFoliage = [];
  const cottonwoodFoliage = [];
  const trunks = [];
  // Keep each tree together across quality tiers. The three instance
  // lists contain different numbers of parts and cannot be cut separately.
  const extraTrunks = [], extraJunipers = [], extraCottonwoods = [];
  function keepTree(x, z) {
    return scatterUnit(x, z, 31) < .45;
  }
  const dummy = new THREE.Object3D();

  function stamp(batch, x, y, z, sx, sy, sz, yaw = 0, tilt = 0) {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, yaw, tilt);
    dummy.updateMatrix();
    batch.push(dummy.matrix.clone());
  }

  function addJuniper(x, y, z, s) {
    const yaw = rand() * Math.PI * 2;
    const tilt = (rand() - 0.5) * 0.36;
    const keep = keepTree(x, z);
    const wind = scatterUnit(x, z, 24);
    const height = .71 + wind * .53;
    stamp(keep ? trunks : extraTrunks, x, y + s * 0.42 * height, z, s * .17, s * 1.32 * height, s * .16, yaw, tilt);
    for (let j = 0; j < 6; j++) {
      const a = yaw + j * 2.25;
      // Offset the crown with the trunk lean and break up the circular canopy.
      const spread = Math.cos(a - yaw);
      const r = s * (j === 0 ? 0.08 : 0.66 + .29 * spread);
      const drift = s * (.22 * spread + .38 * wind);
      stamp(
        keep ? juniperFoliage : extraJunipers,
        x + Math.cos(a) * r + (drift - s * tilt) * Math.cos(yaw),
        y + s * height * (j === 0 ? 1.56 : 0.96 + rand() * 0.48 - 0.25 * spread),
        z + Math.sin(a) * r + s * tilt * Math.sin(yaw),
        s * (0.78 + rand() * 0.25),
        s * height * (0.57 + rand() * .24),
        s * (0.76 + rand() * 0.22),
        a,
      );
    }
  }

  function addCottonwood(x, y, z, s) {
    const yaw = rand() * Math.PI * 2;
    const keep = keepTree(x, z);
    stamp(keep ? trunks : extraTrunks, x, y + s * .82, z, s * .21, s * 2.20, s * .21, yaw, .12);
    for (let j = 0; j < 7; j++) {
      const a = yaw + j * 2.1;
      const r = s * (j < 2 ? 0.2 : 0.85);
      stamp(
        keep ? cottonwoodFoliage : extraCottonwoods,
        x + Math.cos(a) * r,
        y + s * (1.69 + (j === 0 ? 1.13 : rand() * .79 + .24 * Math.cos(a))),
        z + Math.sin(a) * r,
        s * (0.95 + rand() * 0.35),
        s * (0.78 + rand() * 0.25),
        s * (0.95 + rand() * 0.35),
        a,
      );
    }
  }

  // Deterministic aperiodic gate for prop scatter. The shipped cadence was `i % 3` on the
  // upper ledge and `i % 4` on the lower, which is what drew a machined green ring around the
  // butte base at 300 m — every third ledge column planted, in order, all the way round.
  // Hashing the site keeps it reproducible without a period while leaving the shared PRNG
  // stream to the individual plant, not the decision to plant.
  const scatterUnit = (x, z, salt) => {
    const v = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
    return v - Math.floor(v);
  };

  // Sample the exposed shelf on the rendered skin. The planting hints
  // follow the coarser collision shell, sometimes a metre outside a cut.
  const ledgeProbe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 5);
  const ledgeSage = [];
  function dressShelf(spots, lower) {
    for (const spot of spots) {
      const { angle, x, z } = spot;
      const pocket = Math.sin(angle * 5 + (lower ? 1.4 : 0)) + .57 * Math.cos(angle * 9);
      const size = lower ? .72 + rand() * 1.2 : .48 + rand() * .85;
      const yaw = rand() * 6.28;
      const unit = scatterUnit(x, z, lower ? 2 : 1);
      const tree = unit < (lower ? .27 : .34);
      ledgeProbe.ray.origin.set(x, spot.y + 2.5, z);
      const ground = ledgeProbe.intersectObject(butteCliff, false)[0]?.point.y;
      if (ground !== undefined && pocket > -.82) {
        if (tree && pocket > -.05) {
          addJuniper(x, ground - .15, z, lower ? .66 + unit * 1.9 : .58 + unit * 1.5);
          continue;
        }
        if (scatterUnit(x, z, lower ? 12 : 11) < .39) {
          const apron = pocket < 0;
          stamp(stones, x, ground - size * .07, z, size * (apron ? 1.47 : 1.09),
            size * (apron ? .44 : .65), size * .82, yaw, .18 * Math.sin(yaw));
        } else ledgeSage.push({ x, y: ground, z });
      }
      // A skipped tree must not move the river groves or convoy.
      if (tree) for (let k = 0; k < 25; k++) rand();
    }
  }
  dressShelf(upperLedgeSpots, false);
  dressShelf(lowerLedgeSpots, true);

  // Scatter junipers & boulders across outer landmark benches (keep arch window opening 100% open & west benches sparse).
  const benchClusters = [
    [archX + 9, 5, archZ + 13, 5, 9],
    [-122, 1.5, -106, 11, 12],
    [finX, BASIN_Y + finOrigin, finZ, 19, 14],
    [176, -10.5, 68, 11, 12],
    [-90, -7, -44, 8, 5],
    [-96, -7, 44, 8, 5],
  ];
  const deckProbe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 30);
  for (const [bx, by, bz, r, count] of benchClusters) {
    for (let j = 0; j < count; j++) {
      const a = rand() * 6.283;
      const d = r * (0.4 + 0.6 * Math.sqrt(rand()));
      const px = bx + Math.cos(a) * d;
      const pz = bz + Math.sin(a) * d;
      if (Math.hypot(px - archX, pz - archZ) < 13) continue;
      // The ledge drops away at the edge of each cluster.
      deckProbe.ray.origin.set(px, by + 3, pz);
      const perch = deckProbe.intersectObject(formations)[0]?.point.y;
      const unit = scatterUnit(px, pz, 3);
      if (perch === undefined) {
        // The old solid cap always placed a tree even under a fin. Reserve
        // all 25 juniper samples there, including five branch heights. Other
        // ledges have always reserved 20 for a miss. Keep their seed intact.
        const treeSamples = bx === finX && bz === finZ ? 25 : 20;
        const samples = unit < 0.42 ? treeSamples : 3;
        for (let k = 0; k < samples; k++) rand();
        continue;
      }
      if (unit < 0.42) addJuniper(px, perch, pz, 0.62 + unit * 2.1);
      else stamp(stones, px, perch + 0.22, pz, 0.95 + rand() * 1.7, 0.4 + rand() * 0.75, 0.85 + rand() * 1.4, a);
    }
  }

  // Riparian cottonwoods & riverside scrub flanking the winding river channel (-140 m).
  for (let i = 0; i < 165; i++) {
    // Groups of five along each bend, with occasional open stretches.
    const grove = Math.floor(i / 5);
    const z = (grove * 137 % 560) - 280 + (rand() - 0.5) * 19;
    const rx = riverX(z);
    const eastLimit = roadX(z) - rx - 4.5;
    const east = rand() > 0.76 && eastLimit > 10.5;
    const offset = east ? THREE.MathUtils.lerp(10.5, eastLimit, rand()) : -(11 + rand() * 11);
    const x = rx + offset;
    const ground = sampleBasinHeight(x, z);
    if (i % 4 === 0) addCottonwood(x, ground - 0.3, z, 1.35 + rand() * 1.35);
    else addJuniper(x, ground - 0.25, z, 0.75 + rand() * 0.95);
    if (i % 5 === 0) {
      const bankX = rx - 13 - rand() * 7;
      stamp(stones, bankX, sampleBasinHeight(bankX, z), z, 0.9 + rand() * 1.6, 0.45 + rand() * 0.6, 0.9 + rand() * 1.4, rand() * 6.28);
    }
  }

  // Low sage grows in scattered pockets. Keep it in the juniper batch and
  // use a separate seed so the road, river and traffic keep their layouts.
  const lowTrunks = trunks.length, lowJunipers = juniperFoliage.length, lowCottons = cottonwoodFoliage.length;
  trunks.push(...extraTrunks);
  juniperFoliage.push(...extraJunipers);
  cottonwoodFoliage.push(...extraCottonwoods);
  const firstSage = juniperFoliage.length;
  const scrubRand = makeRng(51709);
  function sage(x, y, z, size) {
    const yaw = scrubRand() * Math.PI * 2;
    stamp(juniperFoliage, x, y + size * 0.18, z, size, size * 0.58, size * 0.76, yaw);
  }
  for (const spot of ledgeSage) {
    if (scatterUnit(spot.x, spot.z, 1) > 0.62) sage(spot.x, spot.y, spot.z, 0.45 + scrubRand() * 0.55);
  }
  for (let i = 0; i < 140; i++) {
    const z = scrubRand() * 420 - 210;
    const x = riverX(z) + (i % 2 ? -1 : 1) * (18 + scrubRand() * 86);
    for (let j = 0; j < 5; j++) {
      const px = x + scrubRand() * 16 - 8;
      const pz = z + scrubRand() * 10 - 5;
      if (Math.abs(px - riverX(pz)) < 11 || Math.abs(px - roadX(pz)) < 6) continue;
      sage(px, sampleBasinHeight(px, pz), pz, 0.6 + scrubRand() * 1.15);
    }
  }

  // Seat fallen slabs on the apron triangles, using the existing boulder
  // batch. Low keeps the large stones in each pile and skips the rubble.
  const mainSlabs = [];
  const rubble = [];
  const debrisRng = makeRng(32631);
  const debrisProbe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 22);
  const apronMeshes = [innerEscarpment, formations];
  for (const side of [-1, 1]) {
    for (let startZ = -214; startZ < 220; startZ += 22) {
      const z = startZ + debrisRng() * 17;
      const routeX = side < 0 ? riverX(z) : roadX(z);
      for (const setback of [21, 39, 61]) {
        const x = routeX + side * (setback + debrisRng() * 9);
        debrisProbe.ray.origin.set(x, BASIN_Y + 17, z);
        const face = debrisProbe.intersectObjects(apronMeshes, false)[0]?.point.y;
        if (face === undefined || face < sampleBasinHeight(x, z) + 1.0) continue;

        const size = 1.35 + debrisRng() * 1.85;
        stamp(mainSlabs, x, face + size * 0.20, z, size * 1.3, size * 0.49, size, debrisRng() * 6.28, (debrisRng() - 0.5) * 0.45);
        for (let i = 0; i < 4; i++) {
          const px = x + (debrisRng() - 0.5) * 9;
          const pz = z + (debrisRng() - 0.5) * 11;
          if (routeMargin(px, pz) < 5) continue;
          debrisProbe.ray.origin.set(px, BASIN_Y + 17, pz);
          const surface = Math.max(sampleBasinHeight(px, pz), debrisProbe.intersectObjects(apronMeshes, false)[0]?.point.y ?? -Infinity);
          const chip = 0.4 + debrisRng() * 0.92;
          stamp(rubble, px, surface + chip * 0.18, pz, chip * 1.2, chip * 0.5, chip, debrisRng() * 6.28);
        }
        break;
      }
    }
  }
  // Road cuts expose slabs on the uphill side. Use the existing rubble batch
  // and its quality limit, with a clear strip for the vehicles and posts.
  for (let z = -282; z < 285; z += 25) {
    const setback = 10 + debrisRng() * 9;
    for (let j = 0; j < 4; j++) {
      const pz = z + debrisRng() * 11;
      const px = roadX(pz) + setback + debrisRng() * 4;
      const size = j === 0 ? 2.6 : 0.45 + debrisRng() * 0.85;
      stamp(rubble, px, sampleBasinHeight(px, pz) + size * 0.16, pz,
        size * 1.25, size * 0.47, size, debrisRng() * 3, debrisRng() * 0.38);
    }
  }
  // River bars follow the inside of the bends. Use the existing stone
  // batch and leave a clear channel around the raft and paddle envelope.
  const bars = [];
  for (let site = -330; site < 334; site += 19 + debrisRng() * 21) {
    const side = Math.sin(site * .073 + 1.2) > 0 ? 1 : -1;
    for (let j = 0; j < 18; j++) {
      const z = site + (debrisRng() - .5) * 22;
      const shore = 6.9 + 1.24 * Math.sin(z * .037);
      const offset = Math.max(6.2, shore + 4.8 * debrisRng() - .5);
      const x = riverX(z) + side * offset;
      if (Math.abs(x - roadX(z)) < 5) continue;
      const scale = j < 3 ? 1.2 + debrisRng() * .85 : .36 + debrisRng() * .73;
      const ground = sampleBasinHeight(x, z);
      const y = Math.max(ground, waterY - scale * .23);
      stamp(j < 3 ? bars : rubble, x, y, z, scale * .82, scale * .66, scale * 1.35,
        .46 * Math.cos(z * .05) + .54 * debrisRng(), .26 - .48 * debrisRng());
    }
  }
  mainSlabs.push(...bars);
  // Bake the grove shadows into the channel's vertex colors. Each row
  // is ordered along Z, so only visit neighboring cross sections. Only
  // the trees shared across tiers may darken the shared sand geometry.
  const bank = basin.geometry.attributes;
  const groundPoint = new THREE.Vector3();
  const crownSize = new THREE.Vector3();
  for (let t = 0; t < lowTrunks; t++) {
    const trunk = trunks[t];
    groundPoint.setFromMatrixPosition(trunk);
    if (groundPoint.y > BASIN_Y + 10) continue;
    const h = crownSize.setFromMatrixScale(trunk).y;
    const radius = 2.7 + .86 * h;
    const x = groundPoint.x - sunDirection.x * h;
    const z = groundPoint.z - sunDirection.z * h;
    let lo = 0, hi = bank.position.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bank.position.getZ(mid) < z - radius) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < bank.position.count && bank.position.getZ(i) <= z + radius; i++) {
      const dx = bank.position.getX(i) - x, dz = bank.position.getZ(i) - z;
      const shade = 1 - smoothstep(dx * dx + dz * dz, 0, radius * radius);
      if (shade > 0) bank.color.setXYZ(i, bank.color.getX(i) * (1 - .55 * shade),
        bank.color.getY(i) * (1 - .47 * shade), bank.color.getZ(i) * (1 - .34 * shade));
    }
  }
  const oldLowStoneCount = Math.ceil(stones.length * 0.45);
  stones.splice(oldLowStoneCount, 0, ...mainSlabs);
  stones.push(...rubble);
  const lowBoulderCount = oldLowStoneCount + mainSlabs.length;

  function makeInstanced(geo, mat, list, name) {
    ensureWorldUvs(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    mesh.name = name;
    // Each scenery batch casts once on static tiers and follows the live map in the cart preview.
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    limitRockShadowInstances(mesh);
    for (let i = 0; i < list.length; i++) mesh.setMatrixAt(i, list[i]);
    mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
    ownedGeometries.push(geo);
    return mesh;
  }

  // Angular slabs shear along the same pale bedding planes as the walls.
  // Pinch the darker foot, then bevel the crown to take a thin sunlit edge.
  const slab = new THREE.CylinderGeometry(1, 1, 2, 7, 3);
  const vertices = slab.attributes.position;
  const bedTint = new THREE.Float32BufferAttribute(new Float32Array(vertices.count * 3), 3);
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const r = (y > .9 ? .73 : y < -.9 ? .78 : 1) * (1 + .16 * x - .18 * z * x);
    vertices.setXYZ(i, x * r + .14 * y, y * .82 + .15 * x - .13 * z, z * r);
    c.setHex(y > .9 ? 0xc58461 : y > 0 ? 0xad6a4f : y > -.9 ? 0x8b4836 : 0x5e372f);
    bedTint.setXYZ(i, c.r, c.g, c.b);
  }
  slab.computeVertexNormals();
  slab.setAttribute("color", bedTint);
  const talusRed = material(0xffffff, .96);
  talusRed.vertexColors = true;
  talusRed.flatShading = true;
  const boulderMesh = makeInstanced(slab, talusRed, stones, "slickrock-talus-boulders");
  for (let i = 0; i < stones.length; i++) {
    const m = stones[i].elements;
    const wet = m[13] < BASIN_Y - .35;
    const shelf = m[13] > -70 && Math.hypot(m[12], m[14]) < 42;
    const tint = wet ? 0x998f89 : shelf ? 0xc39184 : 0xfff7e8;
    c.setHex(tint).multiplyScalar(.70 + .39 * scatterUnit(m[12], m[14], 21));
    boulderMesh.setColorAt(i, c);
  }
  // Mottled foliage with dark interiors and sun-bleached tips. Mipmaps
  // blend the small leaf clusters when viewed from the track.
  const leaves = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const tuft = scatterUnit(x >> 2, y >> 2, 23);
      const light = (0.35 + 0.65 * y / 63) * (0.38 + 0.38 * tuft + 0.24 * scrubRand());
      leaves.set([255 * light, 246 * light, 214 * light, 255], (y * 64 + x) * 4);
    }
  }
  const canopy = new THREE.DataTexture(leaves, 64, 64);
  canopy.generateMipmaps = true;
  canopy.minFilter = THREE.LinearMipmapLinearFilter;
  canopy.magFilter = THREE.LinearFilter;
  canopy.wrapS = THREE.RepeatWrapping;
  canopy.needsUpdate = true;
  ownedTextures.push(canopy);
  const juniperMat = material(0xffffff, 0.96);
  const cottonMat = material(0xabc26c, 0.93);
  juniperMat.map = cottonMat.map = canopy;
  const juniperMesh = makeInstanced(new THREE.IcosahedronGeometry(1, 0), juniperMat, juniperFoliage, "slickrock-junipers");
  const leafColor = new THREE.Color();
  for (let i = 0; i < juniperFoliage.length; i++) {
    const tint = i < firstSage ? 0x788b57 : (scrubRand() < 0.55 ? 0xaba56d : 0x85956c);
    juniperMesh.setColorAt(i, leafColor.setHex(tint).multiplyScalar(0.76 + 0.48 * scrubRand()));
  }
  const cottonMesh = makeInstanced(new THREE.IcosahedronGeometry(1, 1), cottonMat, cottonwoodFoliage, "slickrock-cottonwoods");
  const trunkMesh = makeInstanced(new THREE.CylinderGeometry(0.65, 1.0, 1.0, 5), material(0x5a4534, 0.95), trunks, "slickrock-trunks");
  // The highline and roadside use the same weathered posts. Retain the
  // two braced anchors on Low when the less visible road posts disappear.
  const supports = [];
  const hardware = [];
  const up = new THREE.Vector3(0, 1, 0);
  function beam(from, to, w, hex) {
    const delta = to.clone().sub(from);
    dummy.position.lerpVectors(from, to, .5);
    dummy.scale.set(w, delta.length(), w);
    dummy.quaternion.setFromUnitVectors(up, delta.normalize());
    dummy.updateMatrix();
    supports.push(dummy.matrix.clone());
    hardware.push(hex);
  }
  for (const end of [highline.start, highline.end]) {
    const back = Math.sign(end.z);
    const head = end.clone().add(new THREE.Vector3(0, .32, 0));
    beam(head, end.clone().add(new THREE.Vector3(0, -3.4, 0)), .37, 0x785137);
    for (const side of [-1, 1]) {
      const foot = end.clone().add(new THREE.Vector3(side * 1.2, -3.5, 2.6 * back));
      beam(end, foot, .24, 0x654535);
    }
    beam(end.clone().add(new THREE.Vector3(0, -.24, 0)), head, .47, 0xd37a32);
    beam(head, head.clone().add(new THREE.Vector3(0, .12, 0)), .51, 0xf0c87c);
    // Two steel collars and a protective sleeve at the loaded end.
    for (const drop of [.12, .68]) {
      beam(end.clone().add(new THREE.Vector3(0, -drop, 0)),
        end.clone().add(new THREE.Vector3(0, -drop - .12, 0)), .49, 0x403c37);
    }
  }
  const postMesh = makeInstanced(new THREE.BoxGeometry(1, 1, 1), material(0xffffff, .85),
    [...supports, ...postMatrices], "slickrock-road-posts");
  for (let i = 0; i < postMesh.count; i++) postMesh.setColorAt(i, c.setHex(hardware[i] ?? 0x8f7860));

  const fullBoulderCount = stones.length;
  const fullJuniperCount = juniperFoliage.length;
  const fullCottonCount = cottonwoodFoliage.length;
  const fullTrunkCount = trunks.length;

  // ===== 9. River current. One tile carries slopes (RG), turbulent density
  // (B) and curling foam (A). Mips filter the flecks down to a milky wash
  // when the channel is only a few pixels across at the rim.
  const size = 256;
  const spray = new Uint8ClampedArray(size * size * 4);
  const wave = new Float32Array(size * size);
  for (let i = 0; i < wave.length; i++) {
    const u = (i % size) / size, v = Math.floor(i / size) / size;
    const x = 1 + u + (tileFbm(u, v, 5, 5, 151) - .5) * .18;
    const y = 1 + v + (tileFbm(u, v, 5, 5, 163) - .5) * .18;
    const curl = tileFbm(x, y, 8, 7, 171);
    const swell = tileFbm(x, y, 5, 11, 181);
    wave[i] = swell * .74 + curl * .26;
    spray[4 * i + 2] = 128 + (swell - .5) * 420;
    spray[4 * i + 3] = 255 - Math.abs(curl - .5) * 1420;
  }
  for (let i = 0; i < wave.length; i++) {
    const row = i - (i % size);
    const dx = wave[row + (i + 1) % size] - wave[row + (i + size - 1) % size];
    const dz = wave[(i + size) % wave.length] - wave[(i + wave.length - size) % wave.length];
    spray[i * 4] = 128 - dx * 730;
    spray[i * 4 + 1] = 128 - dz * 730;
  }
  const currentMap = new THREE.DataTexture(new Uint8Array(spray.buffer), size, size);
  currentMap.name = "slickrock-current";
  currentMap.wrapS = currentMap.wrapT = THREE.RepeatWrapping;
  currentMap.generateMipmaps = true;
  currentMap.magFilter = THREE.LinearFilter;
  currentMap.minFilter = THREE.LinearMipmapLinearFilter;
  currentMap.anisotropy = 4;
  currentMap.needsUpdate = true;
  ownedTextures.push(currentMap);
  let flow = { value: 0 };
  if (webGpuTsl?.createSlickrockRiverTsl) {
    const riverTslMat = webGpuTsl.createSlickrockRiverTsl(river.material, { sunDirection, currentMap });
    river.material = riverTslMat;
    extras.push(riverTslMat);
    flow = riverTslMat.uniforms.riverFlow;
  } else {
    const riverMat = river.material;
    riverMat.fog = false;
    riverMat.customProgramCacheKey = () => "slickrock-river-current";
    riverMat.onBeforeCompile = (shader) => {
    shader.uniforms.riverFlow = flow;
    shader.uniforms.uCurrentMap = { value: currentMap };
    shader.uniforms.uSlickrockSun = { value: sunDirection };
    shader.vertexShader = "varying vec2 channelUv;\nvarying vec3 canyonPoint;\n"
      + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        channelUv = uv;
        canyonPoint = (modelMatrix * vec4(position, 1.0)).xyz;`);
    shader.fragmentShader = `varying vec2 channelUv;
      varying vec3 canyonPoint;
      uniform float riverFlow;
      uniform sampler2D uCurrentMap;
      uniform vec3 uSlickrockSun;
      ${AERIAL_PERSPECTIVE}\n`
      + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        float bank = smoothstep(0.07, 0.29, min(channelUv.x, 1.0 - channelUv.x));
        // The bed stays fixed. Two turbulent layers drift downstream at
        // 3.25 and 3.5 m/s, close to the speed of the rafts.
        vec2 p = vec2((channelUv.x - 0.5) * 16.0, canyonPoint.z);
        vec4 bed = texture2D(uCurrentMap, p / vec2(36.0, 66.0));
        vec2 stream = p + (bed.ba - 0.5) * vec2(1.26, 0.65);
        vec4 swell = texture2D(uCurrentMap, (stream - vec2(0.0, riverFlow * 3.25)) / vec2(16.0, 32.0));
        vec4 churn = texture2D(uCurrentMap, (stream - vec2(0.0, riverFlow * 3.5)) / vec2(5.0, 8.0) + (swell.ba - 0.5) * 0.065);
        vec4 spray = texture2D(uCurrentMap, (stream - vec2(0.0, riverFlow * 3.375)) / vec2(2.0, 3.0) + churn.rg * 0.055);
        float bar = sin(channelUv.y * 0.93 + sin(channelUv.y * 0.37) * 2.1);
        float rapid = smoothstep(-0.06, 1.05, bar + (bed.b - 0.5) * 1.36) * smoothstep(0.0, 0.53, bank);
        float bubbles = 0.43 * swell.b + 0.22 * churn.b + 0.14 * bed.b + 0.12 * swell.a + 0.16 * churn.a + 0.085 * spray.a;
        float froth = rapid * smoothstep(0.47, 0.79, bubbles);
        vec2 slope = ((swell.rg - 0.5) + (churn.rg - 0.5) * 0.75 + (spray.rg - 0.5) * 0.45) * (0.23 + 0.57 * rapid);
        vec3 pool = mix(vec3(0.043, 0.116, 0.097), vec3(0.055, 0.218, 0.20), bank);
        pool *= 0.68 + 0.33 * swell.b + 0.21 * bed.b + 0.16 * churn.b;
        pool = mix(pool, vec3(0.17, 0.47, 0.42), rapid * bubbles * 0.86);
        diffuseColor.rgb = mix(pool, vec3(0.8, 0.93, 0.86), froth);`)
      .replace("#include <normal_fragment_maps>", `
        vec3 channelTangent = dFdy(canyonPoint) * dFdx(channelUv.x) - dFdx(canyonPoint) * dFdy(channelUv.x);
        vec3 flowAxis = normalize(channelTangent * sign(channelTangent.z) + vec3(0.0, 0.0, 1e-7));
        vec3 across = vec3(flowAxis.z, 0.0, -flowAxis.x);
        vec3 waterNormal = normalize(vec3(0.0, 1.0, 0.0) + bank * (flowAxis * slope.y + across * slope.x));
        normal = normalize(mat3(viewMatrix) * waterNormal);`)
      .replace("#include <opaque_fragment>", `
        vec3 viewDir = normalize(cameraPosition - canyonPoint);
        float fresnel = 0.02 + 0.62 * pow(1.0 - clamp(dot(viewDir, waterNormal), 0.0, 1.0), 5.0);
        float glint = pow(max(0.0, dot(reflect(-uSlickrockSun, waterNormal), viewDir)), 95.0);
        outgoingLight = mix(outgoingLight, vec3(0.44, 0.58, 0.68), fresnel);
        outgoingLight += vec3(0.63, 0.48, 0.30) * (glint * bank * 0.48);
        ${AERIAL_OUTPUT}`);
    };
  }

  const activities = createCanyonActivities({ riverX, waterY, routeEndZ });
  root.add(activities.group);
  activities.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) ownedGeometries.push(obj.geometry);
  });
  extras.push(activities.material);

  // ===== 11a. Rock crawlers: lifted jeeps exploring the flat mesa tops (4 InstancedMeshes vs 212 draws) =====
  const jeepBodyParts = [
    new THREE.BoxGeometry(1.5, 0.55, 2.6).translate(0, 0.98, -0.1),
    new THREE.BoxGeometry(1.3, 0.34, 0.95).translate(0, 1.14, 1.42),
    new THREE.BoxGeometry(0.4, 0.08, 1.0).translate(-0.68 * 1.4, 1.02, 1.0),
    new THREE.BoxGeometry(0.4, 0.08, 1.0).translate(-0.68 * 1.4, 1.02, -1.0),
    new THREE.BoxGeometry(0.4, 0.08, 1.0).translate(0.68 * 1.4, 1.02, 1.0),
    new THREE.BoxGeometry(0.4, 0.08, 1.0).translate(0.68 * 1.4, 1.02, -1.0),
  ];
  const jeepBodyGeo = mergeGeometries(jeepBodyParts, false);
  for (const g of jeepBodyParts) g.dispose();

  const jeepTrimParts = [
    paintVertexColor(new THREE.BoxGeometry(1.15, 0.3, 2.5).translate(0, 0.62, 0), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(1.3, 0.42, 0.06).rotateX(-0.28).translate(0, 1.55, 0.7), 0x24323d),
    paintVertexColor(new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(-0.68, 1.62, 0.72), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(-0.68, 1.62, -1.15), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(0.68, 1.62, 0.72), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(0.68, 1.62, -1.15), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(0.08, 0.08, 1.85).translate(-0.68, 2.02, -0.22), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(0.08, 0.08, 1.85).translate(0.68, 2.02, -0.22), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(1.45, 0.08, 0.08).translate(0, 2.02, 0.72), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(1.45, 0.08, 0.08).translate(0, 2.02, -1.15), 0x1d1d20),
    paintVertexColor(new THREE.BoxGeometry(0.95, 0.09, 0.12).translate(0, 2.12, 0.72), 0xfff1c4),
    paintVertexColor(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 10).rotateX(Math.PI / 2).translate(0, 1.3, -1.52), 0x151515),
  ];
  const jeepTrimGeo = mergeGeometries(jeepTrimParts, false);
  for (const g of jeepTrimParts) g.dispose();

  const jeepCanvasGeo = new THREE.BoxGeometry(1.5, 0.06, 1.95).translate(0, 2.08, -0.22);

  const jeepAxleParts = [
    paintVertexColor(new THREE.CylinderGeometry(0.46, 0.46, 0.36, 10).rotateZ(Math.PI / 2).translate(-0.98, 0, 0), 0x151515),
    paintVertexColor(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 6).rotateZ(Math.PI / 2).translate(-0.98, 0, 0), 0xb9b9b4),
    paintVertexColor(new THREE.CylinderGeometry(0.46, 0.46, 0.36, 10).rotateZ(Math.PI / 2).translate(0.98, 0, 0), 0x151515),
    paintVertexColor(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 6).rotateZ(Math.PI / 2).translate(0.98, 0, 0), 0xb9b9b4),
  ];
  const jeepAxleGeo = mergeGeometries(jeepAxleParts, false);
  for (const g of jeepAxleParts) g.dispose();

  ownedGeometries.push(jeepBodyGeo, jeepTrimGeo, jeepCanvasGeo, jeepAxleGeo);

  const jeepPaintMat = material(0xffffff, 0.55);
  const jeepTrimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.08 });
  const jeepCanvasMat = material(0xcdb78c, 0.97);
  const jeepWheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1 });
  extras.push(jeepTrimMat, jeepWheelMat);
  // Dusty desert tones: the shipped roster carried pure blue, violet and bright white, which
  // read as toy cars at the 200 m these crawl at across the mesa tops.
  const jeepPaintHexes = [0xc9441f, 0x6d7361, 0xd8b23a, 0x4e6b3a, 0xb02a2a, 0xb8ad97, 0x9a6b4a, 0x2f2f33];

  const crawlers = new THREE.Group();
  crawlers.name = "slickrock-rock-crawlers";
  root.add(crawlers);

  function buildJeepPose(hasCanvasTop) {
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    const axles = [];
    for (const wz of [1.0, -1.0]) {
      const axle = new THREE.Object3D();
      axle.position.set(0, 0.46, wz);
      g.add(axle);
      axles.push(axle);
    }
    g.scale.setScalar(2);
    crawlers.add(g);
    return { group: g, wheels: axles, hasCanvasTop };
  }

  // Each crawler loops around a lumpy ellipse kept well inside a flat mesa top
  // (profile radius x formation stretch, rotated by the formation yaw).
  const jeepSites = westMesas.map((m) => ({
    cx: m.x, cz: m.z, y: m.topY, rx: m.rx * 0.85 * 0.5, rz: m.rz * 0.85 * 0.5, rot: m.rot,
  }));
  jeepSites.push({ cx: 200, cz: 172, y: BASIN_Y + 160, rx: 23 * 1.24 * 0.5, rz: 23 * 0.8 * 0.5, rot: -0.4 });
  // Preserve the jeep positions and speeds after removing 10 group radii and 28 × 5 pocket samples.
  for (let i = 0; i < 150; i++) rand();
  const jeepSpecs = [];
  for (const [si, site] of jeepSites.entries()) {
    const convoy = si === 0 || si === 1 ? 2 : 1;
    for (let k = 0; k < convoy; k++) {
      const avgR = (site.rx + site.rz) / 2;
      const idx = jeepSpecs.length;
      const rig = buildJeepPose(idx % 2 === 0);
      // Share one circuit per mesa. The second crawler used to meet
      // the leader head-on twice per lap. Retain the per-rig seed draws.
      const phase = rand() * Math.PI * 2;
      const speed = (2.6 / avgR) * (0.85 + 0.3 * rand());
      const leader = jeepSpecs[idx - k];
      jeepSpecs.push({
        ...site,
        ...rig,
        paintHex: jeepPaintHexes[idx % jeepPaintHexes.length],
        dir: si % 2 === 0 ? 1 : -1,
        phase: k ? leader.phase + Math.PI : phase,
        w: k ? leader.w : speed,
      });
    }
  }

  const jeepCanvasSpecs = jeepSpecs.filter((s) => s.hasCanvasTop);
  const jeepPaintInst = new THREE.InstancedMesh(jeepBodyGeo, jeepPaintMat, jeepSpecs.length);
  const jeepTrimInst = new THREE.InstancedMesh(jeepTrimGeo, jeepTrimMat, jeepSpecs.length);
  const jeepCanvasInst = new THREE.InstancedMesh(jeepCanvasGeo, jeepCanvasMat, Math.max(1, jeepCanvasSpecs.length));
  const jeepWheelInst = new THREE.InstancedMesh(jeepAxleGeo, jeepWheelMat, jeepSpecs.length * 2);
  jeepPaintInst.name = "slickrock-jeep-bodies";
  jeepTrimInst.name = "slickrock-jeep-trims";
  jeepCanvasInst.name = "slickrock-jeep-canvases";
  jeepWheelInst.name = "slickrock-jeep-wheels";
  for (const [ji, s] of jeepSpecs.entries()) {
    jeepPaintInst.setColorAt(ji, c.setHex(s.paintHex));
  }
  if (jeepPaintInst.instanceColor) jeepPaintInst.instanceColor.needsUpdate = true;
  for (const im of [jeepPaintInst, jeepTrimInst, jeepCanvasInst, jeepWheelInst]) {
    im.frustumCulled = false;
    root.add(im);
  }

  const jeepDustPuffs = 5;
  const dustGeo = new THREE.SphereGeometry(1, 6, 4);
  const dustMat = new THREE.MeshBasicMaterial({
    color: 0xd9b48a, transparent: true, opacity: 0.28, depthWrite: false,
  });
  extras.push(dustMat);
  ownedGeometries.push(dustGeo);
  const dust = new THREE.InstancedMesh(dustGeo, dustMat, jeepSpecs.length * jeepDustPuffs);
  dust.name = "slickrock-crawler-dust";
  dust.frustumCulled = false;
  root.add(dust);
  let lowTier = false;

  const jp0 = { x: 0, z: 0 };
  const jp1 = { x: 0, z: 0 };
  function jeepXZ(s, t, out) {
    const ph = s.phase + s.dir * (t * s.w + 0.3 * Math.sin(t * 0.17 + s.phase));
    const lump = 1 + 0.16 * Math.sin(3 * ph + s.phase);
    const lx = s.rx * lump * Math.cos(ph);
    const lz = s.rz * lump * Math.sin(ph);
    const cCos = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    out.x = s.cx + lx * cCos + lz * sn;
    out.z = s.cz - lx * sn + lz * cCos;
  }

  // ===== 11b. Circling canyon hawks and ravens (3 InstancedMeshes vs 64 draws) =====
  // Planar feather outline [x, z, darkness 0..1, y]; fanned from a centre point with neutral value gradient
  // so per-instance species tinting (hawk warm buff vs raven slate) shares 1 InstancedMesh per wing segment.
  function featherFan(outline, center, paleHex, darkHex) {
    const pale = new THREE.Color(paleHex);
    const dark = new THREE.Color(darkHex);
    const pos = [center[0], 0, center[1]];
    const col = [pale.r, pale.g, pale.b];
    for (const [x, z, d, y] of outline) {
      pos.push(x, y ?? 0, z);
      const shade = pale.clone().lerp(dark, d);
      col.push(shade.r, shade.g, shade.b);
    }
    const idx = [];
    for (let i = 1; i <= outline.length; i++) idx.push(0, i, i === outline.length ? 1 : i + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // Right wing, +x outward, +z forward. Inner wing = arm + secondaries.
  const innerOutline = [
    [0, 0.34, 0, 0], [0.55, 0.36, 0, 0.02], [1.0, 0.3, 0.1, 0.03], [1.0, -0.32, 0.55, 0.03],
    [0.7, -0.5, 0.7, 0.02], [0.35, -0.52, 0.55, 0.01], [0, -0.42, 0.2, 0],
  ];
  // Outer wing = hand with splayed primaries; pivots at the wrist. The trailing edge is a
  // smooth swept arc on purpose: the shipped outline zigzagged four times with ~0.2-unit
  // notches, which at hawk scale is 0.17 m — 1.2 px at 90 m — and aliased into a bent claw
  // instead of a bird. Primary separation is carried by these vertex-colour wedges (alternating
  // dark value), which read at close range and never touch the silhouette.
  const outerOutline = [
    [0, 0.30, 0, 0], [0.52, 0.33, 0.15, -0.01], [1.00, 0.25, 0.45, -0.03],
    [1.26, 0.06, 0.90, -0.05], [1.12, -0.12, 0.55, -0.04], [1.00, -0.26, 1.00, -0.03],
    [0.82, -0.35, 0.50, -0.02], [0.60, -0.41, 0.95, -0.01], [0.38, -0.44, 0.50, 0],
    [0.18, -0.40, 0.90, 0], [0, -0.32, 0.40, 0],
  ];

  const stripToPosNormColor = (geo) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", geo.getAttribute("position"));
    out.setAttribute("normal", geo.getAttribute("normal"));
    out.setAttribute("color", geo.getAttribute("color"));
    out.setIndex(geo.getIndex());
    geo.dispose();
    return out;
  };
  const birdTorso = stripToPosNormColor(paintVertexColor(new THREE.SphereGeometry(0.5, 8, 6).scale(0.36, 0.3, 1.3), 0xb09888));
  const birdHead = stripToPosNormColor(paintVertexColor(new THREE.SphereGeometry(0.5, 8, 6).scale(0.25, 0.25, 0.25).translate(0, 0.06, 0.72), 0xb09888));
  const birdBeak = stripToPosNormColor(paintVertexColor(new THREE.ConeGeometry(0.04, 0.17, 5).rotateX(Math.PI / 2).translate(0, 0.03, 0.9), 0xc8b26a));
  const birdTail = featherFan(
    [[-0.1, -0.5, 0, 0], [0.1, -0.5, 0, 0], [0.24, -1.1, 0.6, 0], [0.08, -1.2, 0.8, 0],
      [0, -1.3, 0.8, 0], [-0.08, -1.2, 0.8, 0], [-0.24, -1.1, 0.6, 0]],
    [0, -0.7], 0xee9a72, 0x7c442c,
  );
  const birdBodyMergedGeo = mergeGeometries([birdTorso, birdHead, birdBeak, birdTail], false);
  birdTorso.dispose();
  birdHead.dispose();
  birdBeak.dispose();
  birdTail.dispose();

  const sharedInnerWingGeo = featherFan(innerOutline, [0.5, -0.08], 0xffffff, 0x3b312b);
  const sharedOuterWingGeo = featherFan(outerOutline, [0.5, -0.06], 0xffffff, 0x352b26);
  ownedGeometries.push(birdBodyMergedGeo, sharedInnerWingGeo, sharedOuterWingGeo);

  // Size is per-axis, not a scalar: at 15 px the only species cue that survives is proportion.
  // The hawk is a compact buteo with a long tail and a 1.9 m span (a red-tail is 1.4 m; the
  // extra is for legibility at the 80-100 m the flock orbits at). The raven gets a wider,
  // shallower wing and a heavier body, so it reads as a different animal rather than a
  // dark-coloured hawk.
  //
  // The wings reach 2.40 author units per side (wingRoot 0.14 + wrist 1.0 + outer primary
  // 1.26), so the shipped 1.35 group scale drew a 6.48 m bird — 3.4× the span documented here,
  // 62 px wide at 90 m, and a raven at 5.76 m. Every axis is divided by 3.4 together, because
  // the per-axis *ratios* are the species cue and the absolute size was the defect: the hawk
  // now spans 1.90 m and the raven 1.69 m, ~18 px.
  const species = {
    hawk: {
      size: [0.397, 0.397, 0.397],
      bodyTint: 0x9e7d62,
      wingTint: 0xd8c4a4,
      flapRate: 4.2,
      flapAmp: 0.5,
      bursty: true,
    },
    raven: {
      size: [0.353, 0.276, 0.309],
      bodyTint: 0x24242c,
      wingTint: 0x2c2c34,
      flapRate: 8.5,
      flapAmp: 0.5,
      bursty: false,
    },
  };
  const birdPartMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide,
  });
  extras.push(birdPartMat);

  const birds = new THREE.Group();
  birds.name = "slickrock-canyon-birds";
  root.add(birds);

  function buildBirdPose(kind) {
    const sp = species[kind];
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    g.scale.set(sp.size[0], sp.size[1], sp.size[2]);
    const wings = [];
    for (const side of [1, -1]) {
      const wingRoot = new THREE.Group();
      wingRoot.position.set(0.14 * side, 0.06, 0.18);
      wingRoot.scale.x = side;
      const wrist = new THREE.Group();
      wrist.position.set(1.0, 0, 0);
      wingRoot.add(wrist);
      g.add(wingRoot);
      wings.push({ root: wingRoot, wrist });
    }
    birds.add(g);
    return { group: g, wings, sp };
  }

  const birdCount = 8;
  const flock = [];
  for (let i = 0; i < birdCount; i++) {
    flock.push(buildBirdPose(i % 4 === 3 ? "raven" : "hawk"));
  }
  const birdBodyInst = new THREE.InstancedMesh(birdBodyMergedGeo, birdPartMat, birdCount);
  const birdInnerInst = new THREE.InstancedMesh(sharedInnerWingGeo, birdPartMat, birdCount * 2);
  const birdOuterInst = new THREE.InstancedMesh(sharedOuterWingGeo, birdPartMat, birdCount * 2);
  birdBodyInst.name = "slickrock-bird-bodies";
  birdInnerInst.name = "slickrock-bird-inner-wings";
  birdOuterInst.name = "slickrock-bird-outer-wings";
  for (let i = 0; i < birdCount; i++) {
    const sp = flock[i].sp;
    birdBodyInst.setColorAt(i, c.setHex(sp.bodyTint));
    birdInnerInst.setColorAt(i * 2, c.setHex(sp.wingTint));
    birdInnerInst.setColorAt(i * 2 + 1, c.setHex(sp.wingTint));
    birdOuterInst.setColorAt(i * 2, c.setHex(sp.wingTint));
    birdOuterInst.setColorAt(i * 2 + 1, c.setHex(sp.wingTint));
  }
  for (const im of [birdBodyInst, birdInnerInst, birdOuterInst]) {
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    root.add(im);
  }

  const reducedMotion = typeof window !== "undefined"
    && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const cartDust = createCartDust(ctx.sampleSurface, { reducedMotion });
  root.add(cartDust.mesh, cartDust.chips);
  ownedGeometries.push(cartDust.chips.geometry);
  extras.push(cartDust.chips.material);
  ownedGeometries.push(cartDust.mesh.geometry);
  extras.push(cartDust.mesh.material);

  const pose = new THREE.Object3D();
  let lastTime = 0;
  let heatScale = 1;
  function update(ms, carts = undefined) {
    lastTime = ms;
    const t = reducedMotion ? 0 : ms * 0.001;
    heat.set(t, reducedMotion || lowTier ? 0 : heatScale);
    // Exactly 13 swell tiles, 56 churn tiles and 144 spray tiles per loop on both backends.
    flow.value = t % 128;
    highline.update(t);
    activities.update(t);

    // Tiny pickup truck cruising steadily along the canyon river road (~460 ft below).
    if (!lowTier) {
      const roadZ = ((t * 8.5 + routeEndZ - 25) % (routeEndZ * 2)) - routeEndZ;
      const rx = roadX(roadZ);
      const tangentDx = roadX(roadZ + 1) - roadX(roadZ - 1);
      // Offset slightly into the right-hand lane.
      truckGroup.position.set(rx + 0.85, BASIN_Y + 0.56, roadZ);
      truckGroup.rotation.y = Math.atan2(tangentDx, 2);
      const wheelSpin = t * 8.5 / (0.28 * 1.38);
      for (let wi = 0; wi < truckWheels.length; wi++) {
        const wheel = truckWheels[wi];
        wheel.rotation.x = wheelSpin;
        wheel.updateMatrix();
        truckWheelInst.setMatrixAt(wi, wheel.matrix);
      }
      truckWheelInst.instanceMatrix.needsUpdate = true;
    }

    // Slow desert cloud drift and short puffs at moving wheels.
    skyMat.uniforms.drift.value = (t * 0.0045) % 4096;
    cartDust.update(t, carts);

    // Hawks and ravens circling on thermal loops above the gorge & arch.
    const activeBirds = lowTier ? 4 : flock.length;
    for (let i = 0; i < activeBirds; i++) {
      const { group, wings, sp } = flock[i];
      const orbitCenterX = i < 4 ? 66 : -54;
      const orbitCenterZ = i < 4 ? -68 : 42;
      const radiusX = 24 + (i % 3) * 7;
      const radiusZ = 19 + (i % 2) * 8;
      const dir = i % 2 === 0 ? 1 : -1;
      const speed = 0.13 + (i % 3) * 0.025;
      const a = dir * (t * speed) + i * 1.15;
      // Fly along the orbit tangent, banking into the turn.
      const heading = Math.atan2(-dir * radiusX * Math.sin(a), dir * radiusZ * Math.cos(a));
      const climb = Math.cos(a * 2) * 0.08;
      // Raised band: the low end used to graze 12 m over the pan, which put a dark bird
      // straight onto the lit canyon walls on part of every orbit. 15-30 m keeps most of each
      // circuit sky-backed from a cart at pan height.
      group.position.set(
        orbitCenterX + radiusX * Math.cos(a),
        15 + (i % 4) * 4.2 + Math.sin(a * 2) * 1.8,
        orbitCenterZ + radiusZ * Math.sin(a),
      );
      group.rotation.set(-climb, heading, dir * (0.3 + 0.06 * Math.sin(a * 2 + i)));

      const phase = t * sp.flapRate + i * 1.3;
      const burst = sp.bursty
        ? THREE.MathUtils.smoothstep(Math.sin(t * 0.22 + i * 2.3), 0.55, 0.95)
        : 1;
      const amp = sp.flapAmp * burst + 0.05;
      for (const { root: wingRoot, wrist } of wings) {
        wingRoot.rotation.z = 0.1 + amp * Math.sin(phase);
        wrist.rotation.z = 0.04 + amp * 1.5 * Math.sin(phase - 0.8);
        wrist.rotation.y = 0.3 - 0.12 * burst;
      }
      group.updateMatrixWorld(true);
      birdBodyInst.setMatrixAt(i, group.matrix);
      for (let ws = 0; ws < 2; ws++) {
        const w = wings[ws];
        pose.matrix.multiplyMatrices(group.matrix, w.root.matrix);
        birdInnerInst.setMatrixAt(i * 2 + ws, pose.matrix);
        pose.matrix.multiply(w.wrist.matrix);
        birdOuterInst.setMatrixAt(i * 2 + ws, pose.matrix);
      }
    }
    birdBodyInst.count = activeBirds;
    birdInnerInst.count = activeBirds * 2;
    birdOuterInst.count = activeBirds * 2;
    birdBodyInst.instanceMatrix.needsUpdate = true;
    birdInnerInst.instanceMatrix.needsUpdate = true;
    birdOuterInst.instanceMatrix.needsUpdate = true;

    if (lowTier) return;

    // Rock crawlers: slow lumpy loops across the mesa tops, bodies rocking over the terrain.
    let canvasIdx = 0;
    for (let i = 0; i < jeepSpecs.length; i++) {
      const s = jeepSpecs[i];
      jeepXZ(s, t, jp0);
      jeepXZ(s, t + 0.3, jp1);
      s.group.position.set(jp0.x, s.y, jp0.z);
      s.group.rotation.set(
        0.012 * Math.sin(t * 0.9 + i * 1.7),
        Math.atan2(jp1.x - jp0.x, jp1.z - jp0.z),
        0.014 * Math.sin(t * 1.3 + i * 2.9),
      );
      s.group.updateMatrix();
      jeepPaintInst.setMatrixAt(i, s.group.matrix);
      jeepTrimInst.setMatrixAt(i, s.group.matrix);
      if (s.hasCanvasTop) {
        jeepCanvasInst.setMatrixAt(canvasIdx++, s.group.matrix);
      }
      const spin = t * s.w * (s.rx + s.rz) * 0.5 / 0.92;
      for (let wi = 0; wi < s.wheels.length; wi++) {
        const wheel = s.wheels[wi];
        wheel.rotation.x = spin;
        wheel.updateMatrix();
        pose.matrix.multiplyMatrices(s.group.matrix, wheel.matrix);
        jeepWheelInst.setMatrixAt(i * 2 + wi, pose.matrix);
      }
      for (let k = 0; !reducedMotion && k < jeepDustPuffs; k++) {
        jeepXZ(s, t - 0.5 - k * 0.8, jp1);
        pose.position.set(jp1.x, s.y + 0.7 + 0.4 * k, jp1.z);
        pose.rotation.set(0, 0, 0);
        pose.scale.setScalar((0.6 + 0.3 * k) * (1 - k / 5.5) * 1.3);
        pose.updateMatrix();
        dust.setMatrixAt(i * jeepDustPuffs + k, pose.matrix);
      }
    }
    jeepPaintInst.instanceMatrix.needsUpdate = true;
    jeepTrimInst.instanceMatrix.needsUpdate = true;
    jeepCanvasInst.instanceMatrix.needsUpdate = true;
    jeepWheelInst.instanceMatrix.needsUpdate = true;
    dust.instanceMatrix.needsUpdate = true;
    dust.visible = !reducedMotion && !lowTier;
  }

  function applyQualityTier(knobs) {
    const low = knobs?.skyExtras === false;
    const detailed = knobs?.dustMul >= 1 && knobs?.skyExtras !== false;
    heatScale = low ? 0 : (knobs?.dustMul < 1 ? 0.5 : 1);
    if (detailed && !relief && !isLiveQualityStep()) relief = buildCanyonRelief(root, sunDirection, jeepSites);
    relief?.select(detailed);
    cartDust.applyQualityTier(knobs);
    const tierChanged = lowTier !== low;
    lowTier = low;
    const scree = low ? 0 : 1;
    if (!isLiveQualityStep() && alpineMat.defines.SLICKROCK_ALPINE_SCREE !== scree) {
      alpineMat.defines.SLICKROCK_ALPINE_SCREE = scree;
      alpineMat.needsUpdate = true;
    }
    dust.visible = !reducedMotion && !low;
    jeepPaintInst.visible = !low;
    jeepTrimInst.visible = !low;
    jeepCanvasInst.visible = !low;
    jeepWheelInst.visible = !low;
    truckGroup.visible = !low;
    boulderMesh.count = low ? lowBoulderCount : fullBoulderCount;
    // Low keeps its original tree budget and omits the extra sage at the tail.
    juniperMesh.count = low ? lowJunipers : fullJuniperCount;
    cottonMesh.count = low ? lowCottons : fullCottonCount;
    trunkMesh.count = low ? lowTrunks : fullTrunkCount;
    postMesh.count = supports.length + (low ? 0 : postMatrices.length);
    skyMat.uniforms.cloudStrength.value = low ? 0.45 : 1.0;
    if (tierChanged) update(lastTime);
  }

  update(0);

  return {
    update,
    applyQualityTier,
    dispose() {
      relief?.dispose();
      highline.walker.skeleton.dispose();
      root.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      for (const geo of new Set(ownedGeometries)) geo.dispose();
      for (const mat of extras) mat.dispose();
      for (const tex of ownedTextures) tex.dispose();
    },
  };
}
