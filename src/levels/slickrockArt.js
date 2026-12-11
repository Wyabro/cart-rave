import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createCanyonActivities } from "./slickrockActivities.js";
import { SLICKROCK_AERIAL } from "./slickrockPreview.js";

const BASIN_Y = -140;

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
    vec3 highHaze = mix(vec3(0.49, 0.60, 0.70), vec3(0.35, 0.49, 0.64),
      smoothstep(0.0, 0.55, ray.y));
    vec3 gorgeHaze = vec3(0.61, 0.42, 0.29);
    vec3 hazed = mix(color, mix(highHaze, gorgeHaze, dust * 0.85), scatter);
    // Melt the outermost ring into the sky so the horizon never shows a hard border. The
    // tiered scatter above does the depth work; this only takes the last 45% off the
    // formations parked at 420-590 m, which is the whole visible far tier now that nothing
    // is authored past the 600 m far plane. The old 700-1500 m band was unreachable
    // (dist cannot exceed the far plane) and so melted nothing.
    hazed = mix(hazed, desertSkyGradient(ray), smoothstep(420.0, 590.0, dist) * 0.55);
    return hazed;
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
        return h * (0.26 * along - 0.20 * across);
      case 2:
        return h * (0.06 * along - 0.056 * (1 - THREE.MathUtils.smoothstep(along, -0.42, -0.27)));
      case 3:
        return h * (0.038 - 0.29 * Math.hypot(along - 0.07, 1.45 * across));
      default:
        return h * (0.046 * along + 0.019 * Math.sin(along * 6 + across * 3));
    }
  };
  switch (archetype) {
    case 1: // Blade-fin cluster: narrow and tall, with a stepped spur on one flank.
      return {
        rows: [at(0, 1.10), at(0.18, 0.86), at(0.52, 0.62), at(0.56, 0.68), at(0.90, 0.42), at(1, 0.30)],
        stretchZ: 0.34 + rand() * 0.16,
        flute: 0.24,
        crestRelief,
      };
    case 2: // Stepped bench: wide, two ledges, a hard shoulder break partway up.
      return {
        rows: [at(0, 1.22), at(0.30, 1.02), at(0.52, 1.06), at(0.64, 0.80), at(0.84, 0.84), at(1, 0.58)],
        stretchZ: 0.46 + rand() * 0.22,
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

/**
 * Wind-combed sand streamers lifting off the exposed cap. One instanced draw, with all motion
 * outside the drivable rim. The authored anchors are deterministic so captures and quality-tier
 * switches never reshuffle the effect.
 *
 * @param {THREE.Vector3[]} rim
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createSlickrockSpindrift(rim, { reducedMotion = false } = {}) {
  const count = 32;
  const lowCount = 10;
  const rand = makeRng(83017);
  const geometry = new THREE.PlaneGeometry(1, 1, 4, 1).rotateX(-Math.PI / 2);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  alpha.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("instanceAlpha", alpha);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      tint: { value: new THREE.Color(0xeac49b) },
      strength: { value: 1 },
    },
    vertexShader: `
      attribute float instanceAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = instanceAlpha;
        vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float ends = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.66, 1.0, vUv.x));
        float across = (vUv.y - 0.5) * 2.0;
        float feather = exp(-across * across * 4.5);
        float filament = 0.82 + 0.18 * sin(vUv.x * 19.0 + vUv.y * 7.0);
        float opacity = ends * feather * filament * vAlpha * strength;
        if (opacity < 0.002) discard;
        gl_FragColor = vec4(tint, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = "slickrock-rim-spindrift";
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = !reducedMotion;

  const specs = Array.from({ length: count }, (_, i) => {
    const anchor = rim[Math.floor(i * rim.length / count) % rim.length];
    const radial = new THREE.Vector3(anchor.x, 0, anchor.z).normalize();
    const tangent = new THREE.Vector3(-radial.z, 0, radial.x);
    const direction = radial.clone().addScaledVector(tangent, (rand() - 0.5) * 0.7).normalize();
    return {
      anchor: anchor.clone().addScaledVector(radial, 0.4),
      direction,
      phase: rand(),
      rate: 0.12 + rand() * 0.09,
      drift: 2.8 + rand() * 3.2,
      length: 2.8 + rand() * 3.0,
      width: 0.42 + rand() * 0.46,
      lift: 0.22 + rand() * 0.52,
      opacity: 0.20 + rand() * 0.14,
      yaw: Math.atan2(-direction.z, direction.x),
    };
  });
  const pose = new THREE.Object3D();
  let lastTime = 0;

  function update(t) {
    lastTime = t;
    if (reducedMotion) return;
    for (const [i, spec] of specs.entries()) {
      const age = THREE.MathUtils.euclideanModulo(t * spec.rate + spec.phase, 1);
      const envelope = Math.sin(age * Math.PI) ** 1.4;
      pose.position.copy(spec.anchor).addScaledVector(spec.direction, age * spec.drift);
      pose.position.y += 0.16 + Math.sin(age * Math.PI) * spec.lift + age * 0.18;
      pose.rotation.set(0, spec.yaw, 0);
      pose.scale.set(spec.length * (0.62 + age * 0.65), 1, spec.width * (0.72 + age * 0.5));
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      alpha.setX(i, envelope * spec.opacity);
    }
    mesh.instanceMatrix.needsUpdate = true;
    alpha.needsUpdate = true;
  }

  function applyQualityTier(knobs) {
    const low = knobs?.skyExtras === false;
    mesh.count = low ? lowCount : count;
    material.uniforms.strength.value = low ? 0.65 : 1;
    update(lastTime);
  }

  update(0);
  return { mesh, update, applyQualityTier };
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

  const jacket = 0x20b7c0;
  const trousers = 0x263a51;
  const skin = 0xae7055;
  const colors = [jacket, 0xd66c34, skin, 0xffe3ad, 0x36454c];
  for (let i = 0; i < 2; i++) colors.push(jacket, jacket, skin, trousers, trousers, 0x292730);
  const suitGeo = new THREE.SphereGeometry(1, 8, 6);
  const suitMat = new THREE.MeshStandardMaterial({ roughness: 0.87 });
  const walker = new THREE.InstancedMesh(suitGeo, suitMat, colors.length);
  walker.name = "slickrock-highline-walker";
  walker.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  walker.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.3);
  const color = new THREE.Color();
  colors.forEach((hex, index) => walker.setColorAt(index, color.setHex(hex)));
  walker.instanceColor.needsUpdate = true;

  const pose = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const jointA = new THREE.Vector3();
  const jointB = new THREE.Vector3();
  const jointC = new THREE.Vector3();
  function oval(index, x, y, z, sx, sy, sz) {
    pose.position.set(x, y, z);
    pose.quaternion.identity();
    pose.scale.set(sx, sy, sz);
    pose.updateMatrix();
    walker.setMatrixAt(index, pose.matrix);
  }

  function limb(index, from, to, width) {
    axis.subVectors(to, from);
    const length = axis.length();
    pose.position.copy(from).lerp(to, 0.5);
    pose.quaternion.setFromUnitVectors(up, axis.divideScalar(length));
    pose.scale.set(width, length * 0.5 + width * 0.7, width);
    pose.updateMatrix();
    walker.setMatrixAt(index, pose.matrix);
  }

  // Turn around just off the ledges and hold a readable pose in reduced-motion mode.
  const inset = 2.5;
  const crossing = span - inset * 2;
  const speed = 0.78;
  const walkTime = crossing / speed;
  const legTime = walkTime + 1.4;
  const signs = [-1, 1];
  function lineHeight(u, walkerU, load) {
    const underLoad = u < walkerU ? u / walkerU : (1 - u) / (1 - walkerU);
    return start.y + (end.y - start.y) * u - 4.2 * 4 * u * (1 - u) - load * underLoad;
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

    const baseY = lineHeight(walkerU, walkerU, load);
    walker.position.set(start.x + dx * walkerU, baseY + 0.085, start.z + dz * walkerU);
    walker.rotation.y = yaw + Math.PI * (turn + (direction < 0 ? 1 : 0));
    const hipX = balance * 0.065;
    const shoulderX = balance * 0.16;
    const bob = 0.04 * Math.cos(gait * Math.PI * 4) * stepping;
    jointA.set(hipX, 1.0 + bob, 0);
    jointB.set(shoulderX, 1.52 + bob, 0.055);
    limb(0, jointA, jointB, 0.22);
    oval(1, hipX, 1.025 + bob, 0.015, 0.23, 0.10, 0.175);
    oval(2, shoulderX, 1.70 + bob, 0.07, 0.13, 0.16, 0.13);
    oval(3, shoulderX, 1.81 + bob, 0.07, 0.16, 0.12, 0.155);
    oval(4, shoulderX, 1.31 + bob, -0.17, 0.18, 0.24, 0.11);

    for (const [i, side] of signs.entries()) {
      const part = 5 + i * 6;
      const lift = side * balance * 0.23;
      jointA.set(shoulderX + side * 0.17, 1.51 + bob, 0.04 + side * 0.11);
      // Balance arms hang down and out from the shoulder with the hands flexed back up — the
      // shipped pose went out and *up*, a straight T that read as a mannequin at 90 m.
      jointB.set(shoulderX + side * 0.33, 1.335 + bob + lift * 0.55, 0.06 + side * 0.30);
      jointC.set(shoulderX + side * 0.575, 1.405 + bob + lift * 1.4, -0.02 + side * 0.52);
      limb(part, jointA, jointB, 0.085);
      limb(part + 1, jointB, jointC, 0.064);
      oval(part + 2, jointC.x, jointC.y, jointC.z, 0.08, 0.057, 0.054);

      const phase = (gait + i * 0.5) % 1;
      const swing = Math.max(0, phase * 2 - 1);
      const step = phase < 0.5 ? 0.5 - phase * 2 : swing * swing * (3 - 2 * swing) - 0.5;
      const footZ = stride * step * stepping;
      const footU = walkerU + direction * footZ / span;
      const footY = lineHeight(footU, walkerU, load) - baseY + 0.22 * Math.sin(Math.PI * swing) * stepping;
      jointA.set(hipX + side * 0.135, 1.02 + bob, -0.03);
      jointB.set(side * 0.115 + hipX * 0.5, 0.52 + (footY + bob) * 0.55, footZ * 0.65 + 0.105);
      jointC.set(side * 0.07, footY + 0.14, footZ);
      limb(part + 3, jointA, jointB, 0.113);
      limb(part + 4, jointB, jointC, 0.09);
      oval(part + 5, jointC.x, footY + 0.067, footZ + 0.042, 0.091, 0.071, 0.154);
    }
    walker.instanceMatrix.needsUpdate = true;
  }

  return { webbing, walker, update };
}

/**
 * Builds the carved 3D canyon escarpment, directional La Sal Mountains,
 * open western red canyon country, hero Moab formations, river road + pickup,
 * riparian cottonwoods, cliff junipers, tinaja potholes, soaring birds, and Moab sky.
 *
 * @param {THREE.Group} root
 * @param {{
 *   floor: THREE.Mesh,
 *   butteCliff: THREE.Mesh,
 *   basin: THREE.Mesh,
 *   river: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>,
 *   rim: THREE.Vector3[],
 *   waterY: number,
 *   upperLedgeSpots: Array<{ x: number, y: number, z: number, angle: number }>,
 *   lowerLedgeSpots: Array<{ x: number, y: number, z: number, angle: number }>,
 *   riverX: (z: number) => number,
 *   roadX: (z: number) => number,
 *   sampleBasinHeight: (x: number, z: number) => number,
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
  function weather(material, opts = {}) {
    const isCap = opts.isCap === true;
    const isBasin = opts.isBasin === true;
    const isTower = opts.isTower === true;
    const isRoad = opts.isRoad === true;
    const hasTalus = isTower || opts.hasTalus === true;
    const hasMineralWash = opts.hasMineralWash === true;
    material.fog = false;
    material.customProgramCacheKey = () => `slickrock-geo-${isCap ? "cap" : isTower ? "tower" : isBasin ? "basin" : isRoad ? "road" : hasMineralWash ? "landmark" : hasTalus ? "talus" : "cliff"}`;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMicroMap = { value: texSet.microMap };
      shader.uniforms.uMacroMap = { value: texSet.macroMap };
      shader.uniforms.uRockNormalScale = { value: opts.normalScale ?? 1.15 };
      shader.vertexShader = "varying vec3 canyonPoint;\nvarying vec3 canyonNormal;\n"
        + (isTower ? "attribute float towerLip;\nvarying float canyonLip;\n" : "")
        + (isRoad ? "varying vec2 canyonRoadUv;\n" : "")
        + shader.vertexShader.replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\ncanyonPoint=(modelMatrix*vec4(transformed,1.)).xyz;\ncanyonNormal=normalize(mat3(modelMatrix)*normal);\n"
            + (isTower ? "canyonLip=towerLip;" : "")
            + (isRoad ? "canyonRoadUv=uv;" : ""),
        );
      shader.fragmentShader = `uniform sampler2D uMicroMap, uMacroMap;
        uniform float uRockNormalScale;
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
          float layer = p.y * 0.155 + strataTilt;
          vec2 triUvX = vec2(p.z * 0.048, layer);
          vec2 triUvZ = vec2(p.x * 0.048, layer);
          vec2 triUvY = vec2(p.x * 0.038 + p.z * 0.009, p.z * 0.038 + p.y * 0.021 + 0.07 * sin(p.x * 0.07));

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
          // below lands with it, so the lanes read as polished rock from the chase camera.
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
          ` : ""}
          ${!isCap && !isBasin ? `
          // Let sand and small debris cover the foot of each rock face, following
          // the same color variation and grain as the alluvial floor.
          float sandShade = 0.96 + 0.08 * sin(p.x * 0.04 + p.z * 0.075);
          vec3 sandPigment = vec3(0.552, 0.250, 0.122) * sandShade;
          vec3 sandGrain = colY * microGrain * vec3(0.98, 0.95, 0.92);
          diffuseColor.rgb = mix(diffuseColor.rgb * geo, sandPigment * mix(geo, sandGrain, 0.52), sandCover);
          ` : "diffuseColor.rgb *= geo;"}
        `)
          .replace("#include <roughnessmap_fragment>", isRoad ? `
          float roughnessFactor = clamp(roughness * (0.90 + 0.20 * roadSample.a), 0.5, 0.99);
          ` : `
          float roughnessFactor = roughness;
          float triRough = dot(vec3(sampleX.b, sampleY.b, sampleZ.b), triW);
          // Micro-silica sparkle up close, satin mineral sheen on desert varnish, and rubber polish in tire lanes.
          float microRough = mix(1.0, 0.78 + 0.36 * microSample.b, microFade * 0.75);
          roughnessFactor = clamp(${isTower ? "mix(roughness, 0.88, capBlend)" : "roughness"} * triRough * microRough - varnish * 0.16 - capTirePolish * 0.15 + flank * 0.10${isCap || isTower ? " - capDome * 0.12" : ""}, 0.32, 0.99);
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
          ${hasTalus ? "worldPerturb *= 1.0 - 0.82 * talusRelief;" : ""}
          worldPerturb -= wn * dot(wn, worldPerturb);
          vec3 triWorldN = normalize(wn + worldPerturb);
          normal = normalize((viewMatrix * vec4(triWorldN, 0.0)).xyz);
        `);
    };
  }

  weather(floor.material, { isCap: true, normalScale: 1.0 });
  weather(butteCliff.material, { isTower: true, normalScale: 1.25 });
  weather(basin.material, { isBasin: true, normalScale: 0.75 });

  function material(color, roughness = 0.94) {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
    extras.push(m);
    return m;
  }

  const wingateRed = new THREE.Color(0xc67855);
  const navajoBuff = new THREE.Color(0xe0a57c);
  const chinleVar = new THREE.Color(0xb1674c);
  const formationMaterial = material(0xffffff, 0.93);
  formationMaterial.vertexColors = true;
  weather(formationMaterial, { normalScale: 1.2, hasTalus: true, hasMineralWash: true });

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

  /**
   * Queues a static rock formation for merging while keeping a
   * zero-draw Object3D anchor in the scene graph for spatial landmark lookups.
   * @param {THREE.BufferGeometry} geo
   * @param {THREE.Color} tint
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} [footBlendHeight]
   */
  function placeBatchedFormation(geo, tint, x = 0, y = 0, z = 0, footBlendHeight = 0) {
    ensureWorldUvs(geo);
    geo.computeBoundingBox();
    const bounds = geo.boundingBox.clone();
    if (x !== 0 || y !== 0 || z !== 0) geo.translate(x, y, z);
    const clean = new THREE.BufferGeometry();
    clean.setAttribute("position", geo.getAttribute("position"));
    clean.setAttribute("normal", geo.getAttribute("normal"));
    clean.setAttribute("uv", geo.getAttribute("uv"));
    let colors = geo.getAttribute("color");
    if (!colors) {
      const positions = clean.getAttribute("position");
      const pigment = new THREE.Color();
      colors = new THREE.Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
      for (let i = 0; i < colors.count; i++) {
        const amount = footBlendHeight ? THREE.MathUtils.smoothstep(positions.getY(i) - y, 0, footBlendHeight) : 1;
        pigment.copy(wingateRed).lerp(tint, amount);
        colors.setXYZ(i, pigment.r, pigment.g, pigment.b);
      }
    }
    clean.setAttribute("color", colors);
    clean.setIndex(geo.getIndex());
    geo.dispose();
    staticFormations.push(clean);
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
    const rows = toe ? [...apron.map(([h]) => [h, baseRadius]), ...profile.slice(1)] : profile;
    const cosRot = Math.cos(rotY);
    const sinRot = Math.sin(rotY);
    const pts = [];
    const colors = [];
    const idx = [];
    const pigment = new THREE.Color();
    for (let j = 0; j < rows.length; j++) {
      const [h, rad] = rows[j];
      const isApron = toe && j < apron.length;
      const bed = toe ? Math.max(0, j - apron.length + 1) : j;
      pigment.copy(tint);
      if (opts.upperTint) {
        const [from, to, upperTint] = opts.upperTint;
        pigment.lerp(upperTint, THREE.MathUtils.smoothstep(h, from, to));
      }
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides;
        const facet = 1
          + flute * 1.15 * Math.abs(Math.sin(a * 2.5 + phase))
          + flute * 0.75 * Math.cos(a * 5 - bed * 0.18 + phase)
          - flute * 0.55;
        const localX = Math.cos(a) * stretchX;
        const localZ = Math.sin(a) * stretchZ;
        let r = rad * facet + (opts.radiusRelief?.(h, a) ?? 0);
        let py = h + 0.22 * Math.sin(a * 3 + phase);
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
        colors.push(pigment.r, pigment.g, pigment.b);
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
    return placeBatchedFormation(geo, tint, x, y, z);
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
        const facet = 1 + 0.10 * Math.cos(a * 3 + t * 8) + 0.065 * Math.sin(a * 5 - t * 6);
        const crown = smoothstep(t, 0.29, 0.43) * (1 - smoothstep(t, 0.58, 0.74));
        const outerEdge = smoothstep(Math.cos(a), 0.18, 0.82);
        const along = Math.cos(a) * width * facet * lerp(1, 0.56, crown * outerEdge);
        const depth = Math.sin(a) * thickness * facet;
        const px = center.x + normal.x * along + across.x * depth;
        const pz = center.z + across.z * depth;
        const py = archDeck + center.y + normal.y * along + across.y * depth + crestRelief(px, pz) * foot;
        positions.push(px, py, pz);
        pigment.copy(archDeckTint).lerp(navajoBuff, smoothstep(center.y, 0, 20) * 0.68);
        colors.push(pigment.r, pigment.g, pigment.b);
        if (row > 0) {
          const current = firstPier + row * ringSize + i;
          const next = firstPier + row * ringSize + (i + 1) % ringSize;
          indices.push(current - ringSize, next, current, current - ringSize, next - ringSize, next);
        }
      }
    }

    const lastPier = firstPier + spanSteps * ringSize;
    const deckVertices = [];
    function outline(start, count) {
      return Array.from({ length: count }, (_, i) => {
        const vertex = start + i;
        deckVertices.push(vertex);
        return new THREE.Vector2(positions[vertex * 3], positions[vertex * 3 + 2]);
      });
    }
    const rim = outline(rimStart, rimCount);
    const heel = outline(firstPier, ringSize);
    const toe = outline(lastPier, ringSize);
    const points = [...rim, ...heel, ...toe];
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rim, [heel, toe])) {
      const cross = (points[b].x - points[a].x) * (points[c].y - points[a].y)
        - (points[b].y - points[a].y) * (points[c].x - points[a].x);
      if (cross < 0) indices.push(deckVertices[a], deckVertices[b], deckVertices[c]);
      else indices.push(deckVertices[a], deckVertices[c], deckVertices[b]);
    }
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

  // SW Landmark: Cathedral Row of 4 Slab Sandstone Fins (angular flat-crested blades, not bullet cones).
  const finBench = buildFormation(-128, BASIN_Y, 76, [
    [0, 66], [26, 54], [54, 44], [58, 46], [92, 34], [98, 36], [128, 28], [132, 30],
  ], { stretchX: 1.32, stretchZ: 0.84, rotY: 0.46, tint: wingateRed, sides: 18 });
  finBench.name = "slickrock-fins-bench";

  /**
   * Builds a genuine weathered Navajo sandstone fin blade: thin, tall, jagged notched
   * crest along the blade length with horizontal strata steps (not a tapered cylinder).
   */
  function buildSandstoneFin(fx, fy, fz, length, thick, height, yaw, tint, seedOffset) {
    const segL = 12;
    const rows = [0, 0.16, 0.30, 0.34, 0.50, 0.64, 0.68, 0.83, 0.92, 1];
    const xyz = [];
    const idx = [];
    const ring = segL * 2;
    for (let r = 0; r < rows.length; r++) {
      const vt = rows[r];
      const yBase = r === 0 ? -1.0 : vt * height;
      const ledge = r === 3 || r === 6 ? 0.11 : 0;
      const halfThick = thick * (0.55 - 0.18 * vt + ledge + 0.06 * Math.sin(vt * 7 + seedOffset));
      // Per-row lateral step plus a wobble along the blade: a blade milled from two flat sheets
      // reads as an extrusion at 20-40 m, which is exactly the distance these are framed at.
      const halfLen = length * (0.52 - 0.14 * Math.pow(vt, 1.8)) * (1 + 0.045 * Math.sin(r * 2.3 + seedOffset));
      for (let side = 0; side < 2; side++) {
        const sSign = side === 0 ? -1 : 1;
        for (let i = 0; i < segL; i++) {
          const u = (i / (segL - 1)) * 2 - 1;
          const xLoc = (side === 0 ? u : -u) * halfLen;
          // Angular crest notches at the top row, straight horizontal ledges below.
          const crestNotch = vt > 0.78
            ? (1.8 * Math.sin(u * 4.5 + seedOffset) + 1.2 * Math.cos(u * 8.2 - seedOffset)) * (vt - 0.78) * 4.5
            : 0;
          const endDrop = vt > 0.7 ? -Math.pow(Math.abs(u), 2.4) * height * 0.22 : 0;
          const lean = thick * vt * vt * (0.28 * Math.sin(u * 3.7 + seedOffset));
          const zLoc = lean + sSign * halfThick * (0.85 + 0.22 * Math.sin(u * 5 + r + seedOffset)
            + 0.16 * Math.sin(u * 9 + r * 1.7 + seedOffset));
          xyz.push(xLoc, yBase + crestNotch + endDrop, zLoc);
        }
      }
      if (r > 0) {
        for (let k = 0; k < ring; k++) {
          const cur = r * ring + k;
          const nxt = r * ring + ((k + 1) % ring);
          idx.push(cur - ring, cur, nxt, cur - ring, nxt, nxt - ring);
        }
      }
    }
    // Cap narrow jagged fin crest.
    const topStart = (rows.length - 1) * ring;
    for (let i = 0; i < segL - 1; i++) {
      const f0 = topStart + i;
      const f1 = topStart + i + 1;
      const b0 = topStart + (ring - 1 - i);
      const b1 = topStart + (ring - 2 - i);
      idx.push(f0, b0, f1, f1, b0, b1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    geo.setIndex(idx);
    geo.rotateY(yaw);
    geo.computeVertexNormals();
    ensureWorldUvs(geo, 0.05);
    return placeBatchedFormation(geo, tint, fx, fy, fz, height * 0.34);
  }

  const finSpecs = [
    { offsetAlong: -10, offsetAcross: -15, len: 24, thick: 3.4, topH: 21 },
    { offsetAlong: -2, offsetAcross: -4.5, len: 32, thick: 4.1, topH: 30 },
    { offsetAlong: 6, offsetAcross: 6.0, len: 28, thick: 3.8, topH: 26 },
    { offsetAlong: 13, offsetAcross: 15.5, len: 20, thick: 3.0, topH: 18 },
  ];
  const finAngle = 0.46;
  for (const [fi, f] of finSpecs.entries()) {
    const fx = -128 + Math.cos(finAngle) * f.offsetAlong - Math.sin(finAngle) * f.offsetAcross;
    const fz = 76 + Math.sin(finAngle) * f.offsetAlong + Math.cos(finAngle) * f.offsetAcross;
    const finMesh = buildSandstoneFin(
      fx,
      -9.5,
      fz,
      f.len,
      f.thick,
      f.topH,
      finAngle,
      fi % 2 === 0 ? wingateRed : navajoBuff,
      fi * 1.9 + 0.7,
    );
    finMesh.name = `slickrock-fin-${fi}`;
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
    [0, 38], [32, 29], [64, 23], [70, 24], [106, 18], [112, 19], [126, 16], [131, 14.5], [133, 12.8],
  ], { stretchX: 1.0, stretchZ: 0.72, rotY: 0.25, tint: wingateRed, sides: 8, flute: 0.15 });
  westFinN.name = "slickrock-west-window-n";

  const westFinS = buildFormation(-96, BASIN_Y, 44, [
    [0, 40], [34, 30], [68, 23], [74, 24], [108, 17], [114, 18], [127, 15], [131, 13.5], [133, 11.8],
  ], { stretchX: 0.96, stretchZ: 0.64, rotY: -0.18, tint: wingateRed, sides: 8, flute: 0.15 });
  westFinS.name = "slickrock-west-window-s";

  // The two foreground sandstone benches frame the highline across the west gorge.
  const highline = createCanyonHighline(
    new THREE.Vector3(-102, -6.76, 37.5),
    new THREE.Vector3(-92, -6.8, -36.5),
  );
  root.add(highline.webbing, highline.walker);
  ownedGeometries.push(highline.webbing.geometry, highline.walker.geometry);
  extras.push(highline.webbing.material, highline.walker.material);

  // ===== 3. Moab Daytime Sky Dome + Sun Halo + Drifting Clouds =====
  // Outputs linear RGB so EffectComposer's OutputPass applies ACES + sRGB once (zero bloom blowout).
  const skyMat = new THREE.ShaderMaterial({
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

      void main() {
        vec3 d = normalize(vRay);
        float h = max(d.y, 0.0);

        vec3 skyCol = desertSkyGradient(d);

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
  const scarpMat = material(0xffffff, 0.94);
  scarpMat.vertexColors = true;
  scarpMat.side = THREE.DoubleSide;
  weather(scarpMat, { normalScale: 1.25 });
  const innerScarpMat = material(0xffffff, 0.94);
  innerScarpMat.vertexColors = true;
  innerScarpMat.side = THREE.DoubleSide;
  weather(innerScarpMat, { normalScale: 1.25, hasTalus: true });

  // Multi-tier Colorado Plateau escarpment profile: Chinle talus -> vertical Wingate cliff -> Kayenta cap.
  const scarpProfile = [
    [-142, -73, 0xc48962],
    [-139, -58, 0xc48962],
    [-136, -48, 0xbc805c],
    [-131, -40, 0xb9825c],
    [-124, -34, 0xb67b58],
    [-112, -29, 0xb07558],
    [-82, -20, 0xba7c5c],
    [-64, -12, 0x995842],
    [-46, -8, 0xb4694a],
    [-32, -4, 0x9b543f],
    [-21, 0, 0xc37651],
    [-12, 2, 0xb26247],
    [-6, 5, 0xd49268],
    [-1, 7, 0xdca075],
    [2, 14, 0xc78962],
    [3, 28, 0xbd8461],
    [2, 54, 0xb07c5c],
  ];

  // Escarpment angle helper: distance along circle wrapped to [-PI, PI].
  const angDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  function routeClearance(angle, radius) {
    const x = radius * Math.cos(angle);
    const z = radius * Math.sin(angle);
    const west = riverX(z) - 15;
    const east = roadX(z) + 15;
    return 1 - THREE.MathUtils.smoothstep(Math.max(west - x, x - east), 0, 26);
  }

  const archAngle = Math.atan2(archZ, archX);
  const fanRunout = [1, 0.98, 0.82, 0.62, 0.39, 0.15];
  const fanRelief = [0, 0.8, 2.7, 4.3, 4.6, 2.5];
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
    const ribs = (1.9 * Math.abs(Math.sin(a * 29 + Math.sin(a * 9))) + 0.75 * Math.sin(a * 67))
      * THREE.MathUtils.smoothstep(baseY, -145, -107);

    // Flat-topped canyonlands mesa plateaus with crisp shoulder breaks rather than rounded hills.
    const p1 = THREE.MathUtils.smoothstep(Math.sin(a * 2 - 0.3), -0.15, 0.22);
    const p2 = THREE.MathUtils.smoothstep(Math.cos(a * 4 + 0.8), 0.15, 0.42);
    const notch = THREE.MathUtils.smoothstep(Math.sin(a * 5 + 0.3), 0.55, 0.88);
    const mesaCap = 5 + 9 * p1 + 6 * p2 - 12 * notch;

    const riseFrac = THREE.MathUtils.smoothstep(baseY, -142, -14);
    let height = baseY + mesaCap * riseFrac;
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
    const radius = 205 + headland + alcove + dr + ribs + wash * 42 + westOpen * 35
      + archAlcove * aboveTalus + apron * (1 - aboveTalus) - fanOffset;
    c.setHex(col).multiplyScalar(0.94 + 0.08 * Math.sin(a * 37 + row * 0.4));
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
    return [radius, THREE.MathUtils.lerp(height, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, innerScarpMat);
  innerEscarpment.name = "slickrock-canyon-escarpment";

  // Distant freestanding flat-topped red-rock butte visible straight through the SE wash gap!
  const washButte = buildFormation(200, BASIN_Y, 172, [
    [0, 56], [28, 46], [62, 38], [68, 40], [104, 32], [110, 34],
    [142, 28], [150, 29], [158, 26], [160, 23],
  ], { stretchX: 1.24, stretchZ: 0.8, rotY: -0.4, tint: wingateRed, sides: 10, flute: 0.14 });
  washButte.name = "slickrock-distant-wash-butte";

  // Continue the last escarpment row into closed ranks of benches and rolling badlands.
  // The shared crest vertices eliminate the seam, including where the river cuts through.
  const heightsEast = [-147, -136, -119, -102, -62, -30, -12, 2, 10, 12, 9];
  const heightsWest = [-147, -137, -122, -108, -74, -44, -26, -16, -10, -8, -11];
  const rimRadii = [292, 310, 323, 330, 338, 344, 350, 358, 370, 388, 410];
  // Aerial perspective runs on albedo as well as haze: this tier is read purely as silhouette,
  // so luma has to *fall* with radius. The shipped order rose 0.575 -> 0.641 from 292 m to
  // 370 m (Rec.709 on the sRGB hexes) while the shader's haze adds only +0.03 luma over that
  // span, which made the far crest the brightest band on the skyline — inverted depth. Rec.709
  // luma drops 0.575, 0.527, 0.510, 0.490, 0.432, 0.418, 0.403, 0.389, 0.365, 0.348, 0.330
  // across 292-410 m; the same vermilion family, with the desert varnish/iron-oxide ramp doing
  // the work, and the haze mix (10.7% at 292 m, 18.1% at 410 m toward a 0.57 luma sky) still
  // lifts the far crest back up over its raw albedo.
  const rimColors = [0xc48962, 0xb97c5a, 0xb37856, 0xb07255, 0xa86148, 0xa85c44, 0xa25940, 0x9c563e, 0x955039, 0x8f4c36, 0x89482f];
  // Only two badlands tiers survive, because the rest of them were past the far plane: a row's
  // radius runs baseRadius + up to 42 m of ring wave, and the camera can stand ~40 m off the
  // arena centre, so 497 m is the last stop that still rasterises inside 600 m. The 552-1320 m
  // rows (~25% of this grid's rows) were uploaded, skinned by the vertex shader and never drawn.
  const desertProfile = [
    [464, -8, 0xbb8b6c], [497, -29, 0xae7859],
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

    const mesa = 5.5 * THREE.MathUtils.smoothstep(Math.sin(a * 6 + 0.5), 0.15, 0.48);
    const baseY = THREE.MathUtils.lerp(heightsEast[row], heightsWest[row], westFrac);
    const radius = rimRadii[row] + wave + westFrac * 14;
    const height = baseY + (row >= 7 ? mesa * (1 - 0.55 * westFrac) : 0);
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
      [h * 0.86, m.rx * 0.91],
      [h * 0.97, m.rx * 0.88],
      [h, m.rx * 0.85],
    ], {
      stretchX: 1.0,
      stretchZ: m.rz / m.rx,
      rotY: m.rot,
      tint: mi % 2 === 0 ? wingateRed : navajoBuff,
      sides: 10,
      flute: 0.14,
    });
    mesa.name = `slickrock-west-mesa-${mi}`;
  }

  // Far western desert plateau terraces behind westMesas (ends submerged behind closed outer ring).
  const farWestHorizon = terrainRing(140, 6, (a, row) => {
    const endFade = Math.min(
      THREE.MathUtils.smoothstep(a, 1.55, 1.95),
      1 - THREE.MathUtils.smoothstep(a, 4.35, 4.78),
    );
    const heights = [-144, -92, -46, -16, -2, 0];
    const radii = [420, 434, 446, 460, 478, 504];
    const cols = [0xb2775b, 0xbf7d5d, 0xaf654b, 0xc37c59, 0xce906c, 0xc38f70];
    const bench = smoothstep(Math.sin(a * 5.4 + 0.1) + 0.28 * Math.sin(a * 14.0 - 0.5), -0.45, 0.42);
    const cuts = smoothstep(Math.cos(a * 8.0 - 0.4 + 0.22 * Math.sin(a * 17.0)), 0.64, 0.98);
    const mesaStep = (12 + 14 * bench - (10 + 14 * bench) * cuts) * smoothstep(row, 2, 4);
    const wave = 14 * Math.cos(a * 6 - 0.4) + 4 * Math.sin(a * 19) + 19 * cuts;
    const y = lerp(-50, heights[row] + mesaStep, endFade);
    c.setHex(cols[row]).multiplyScalar(0.96 + 0.05 * Math.cos(a * 31));
    const radius = radii[row] + wave;
    return [radius, THREE.MathUtils.lerp(y, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, scarpMat, { startAngle: 1.55, endAngle: 4.78, closed: false });
  farWestHorizon.name = "slickrock-west-canyon-horizon";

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
    [30, -721, 22, 76, -0.46], [232, -687, 12, 61, 0.49],
    [-596, -123, 32, 81, -0.22], [-680, 68, 20, 88, 0.48],
    [-583, 230, 43, 67, 0.23],
  ].entries()) {
    const pullIn = Math.min(1, 560 / (Math.hypot(x, z) + radius * 1.4256));
    const height = top - BASIN_Y;
    const shape = distantSilhouette(i + 1, { height, radius: radius * pullIn, rand: silhouetteRand });
    buildFormation(x * pullIn, BASIN_Y, z * pullIn, shape.rows, {
      stretchZ: shape.stretchZ, rotY: yaw, tint: navajoBuff, sides: 12,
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

  const alpineMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.FrontSide,
    fog: false,
  });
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
        diffuseColor.rgb *= mix(vColor.rgb, vSnowCol, snowCover)
          * mix(vec3(0.48, 0.62, 0.80), vec3(0.97, 0.98, 0.99), sunFacing)
          * (0.62 + 0.37 * baseGrain + 0.10 * screeGrain);
        // Aerial perspective: pull the whole range toward horizon haze so the summits never
        // out-glow the sky and the foothills melt into the valley instead of cutting out.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.44, 0.55, 0.66), 0.26);`,
      );
  };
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
  const roadPoints = [];
  const roadFaces = [];
  const roadUvs = [];
  const roadY = BASIN_Y + 0.52;
  const roadSteps = 270;
  const postMatrices = [];
  const postMatHelper = new THREE.Object3D();

  for (let i = 0; i <= roadSteps; i++) {
    const z = THREE.MathUtils.lerp(-routeEndZ, routeEndZ, i / roadSteps);
    const x = roadX(z);
    roadPoints.push(x - 2.1, roadY, z, x + 2.1, roadY, z);
    roadUvs.push(0, i * 0.4, 1, i * 0.4);
    if (i > 0) {
      const k = i * 2;
      roadFaces.push(k - 2, k, k - 1, k - 1, k, k + 1);
      if (i % 7 === 0) {
        postMatHelper.position.set(x - 2.45, roadY + 0.35, z);
        // 0.30 m, not 0.12: the road is ~180 m from the cap at 4.8 px/m, so the authored post
        // was 0.58 px wide — sub-pixel, and it aliased into a dashed flicker along the strip.
        postMatHelper.scale.set(0.30, 0.7, 0.30);
        postMatHelper.rotation.set(0, 0, 0);
        postMatHelper.updateMatrix();
        postMatrices.push(postMatHelper.matrix.clone());
      }
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(roadPoints, 3));
  roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadFaces);
  roadGeo.computeVertexNormals();
  // The road was the one lit surface in the arena still running on `scene.fog` while the rock
  // either side used the in-shader aerial, so road and rock parted company with distance; and
  // it was a flat 0x524c47 with no map even though it carries real UVs. `weather` fixes both —
  // same haze, and the shared macro map sampled through those UVs at road scale.
  const asphaltMat = material(0x524c47, 0.92);
  weather(asphaltMat, { isRoad: true });
  const asphalt = place(roadGeo, asphaltMat, 0, 0, 0);
  asphalt.name = "slickrock-river-road";
  // The centre dashes are gone: a WebGL `LineSegments` is always one device pixel wide, so at
  // ~180 m the dashes were sub-pixel aliasing noise rather than road markings. Nothing replaces
  // them — the strip is 4.2 m of gravel at 4.8 px/m and never had the resolution to show a line.

  // Miniature desert pickup truck: merged vertex-colored body (1 draw) + spinning axle pairs (1 draw).
  const truckGroup = new THREE.Group();
  truckGroup.name = "slickrock-pickup-truck";
  const paintVertexColor = (geo, hex) => {
    const col = new THREE.Color(hex);
    const count = geo.getAttribute("position").count;
    const arr = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      arr[k * 3] = col.r;
      arr[k * 3 + 1] = col.g;
      arr[k * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return geo;
  };
  // Faded oxide red over dusty cream: the shipped bright red + cream at roughness 0.45 read as
  // a product-lit toy at 460 ft down the canyon.
  const bodyGeo = paintVertexColor(new THREE.BoxGeometry(1.45, 0.65, 3.2).translate(0, 0.5, 0), 0xa8452c);
  const cabGeo = paintVertexColor(new THREE.BoxGeometry(1.32, 0.56, 1.25).translate(0, 1.05, 0.35), 0xdfd6c2);
  const glassGeo = paintVertexColor(new THREE.BoxGeometry(1.35, 0.34, 1.05).translate(0, 1.0, 0.4), 0x1b2630);
  const truckMergedGeo = mergeGeometries([bodyGeo, cabGeo, glassGeo], false);
  bodyGeo.dispose();
  cabGeo.dispose();
  glassGeo.dispose();
  const axleWheelL = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8).rotateZ(Math.PI / 2).translate(-0.7, 0, 0);
  const axleWheelR = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8).rotateZ(Math.PI / 2).translate(0.7, 0, 0);
  const axleGeo = mergeGeometries([axleWheelL, axleWheelR], false);
  axleWheelL.dispose();
  axleWheelR.dispose();
  ownedGeometries.push(truckMergedGeo, axleGeo);

  const truckChassisMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.03 });
  extras.push(truckChassisMat);
  const tireMat = material(0x18181a, 0.9);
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
    stamp(trunks, x, y + s * 0.5, z, s * 0.20, s * 1.15, s * 0.19, yaw, tilt);
    for (let j = 0; j < 6; j++) {
      const a = yaw + j * 2.25;
      const r = s * (j === 0 ? 0.08 : 0.62);
      stamp(
        juniperFoliage,
        x + Math.cos(a) * r,
        y + s * (j === 0 ? 1.48 : 0.92 + rand() * 0.34),
        z + Math.sin(a) * r,
        s * (0.78 + rand() * 0.25),
        s * (0.52 + rand() * 0.2),
        s * (0.76 + rand() * 0.22),
        a,
      );
    }
  }

  function addCottonwood(x, y, z, s) {
    const yaw = rand() * Math.PI * 2;
    stamp(trunks, x, y + s * 0.9, z, s * 0.24, s * 1.9, s * 0.24, yaw, 0.06);
    for (let j = 0; j < 7; j++) {
      const a = yaw + j * 2.1;
      const r = s * (j < 2 ? 0.2 : 0.85);
      stamp(
        cottonwoodFoliage,
        x + Math.cos(a) * r,
        y + s * (1.85 + (j === 0 ? 0.65 : rand() * 0.45)),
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

  // Plant Utah junipers & angular talus boulders naturally on the upper cliff ledge pockets.
  for (let i = 0; i < upperLedgeSpots.length; i++) {
    const spot = upperLedgeSpots[i];
    const bScale = 0.48 + rand() * 0.85;
    const yaw = rand() * 6.28;
    if (scatterUnit(spot.x, spot.z, 11) < 0.55) {
      stamp(stones, spot.x, spot.y + bScale * 0.18, spot.z, bScale * 1.35, bScale * 0.55, bScale, yaw);
    }
    const unit = scatterUnit(spot.x, spot.z, 1);
    if (unit < 0.34) {
      addJuniper(spot.x, spot.y - 0.12, spot.z, 0.58 + unit * 1.5);
    }
  }

  // Plant fractured talus slabs on the lower 200-ft rock shelf pockets.
  for (let i = 0; i < lowerLedgeSpots.length; i++) {
    const spot = lowerLedgeSpots[i];
    const bScale = 0.72 + rand() * 1.2;
    const yaw = rand() * 6.28;
    if (scatterUnit(spot.x, spot.z, 12) < 0.55) {
      stamp(stones, spot.x, spot.y + bScale * 0.18, spot.z, bScale * 1.35, bScale * 0.58, bScale * 1.05, yaw);
    }
    const unit = scatterUnit(spot.x, spot.z, 2);
    if (unit < 0.27) {
      addJuniper(spot.x, spot.y - 0.12, spot.z, 0.66 + unit * 1.9);
    }
  }

  // Scatter junipers & boulders across outer landmark benches (keep arch window opening 100% open & west benches sparse).
  const benchClusters = [
    [archX + 9, 5, archZ + 13, 5, 9],
    [-122, 1.5, -106, 11, 12],
    [-128, -9.5, 76, 19, 14],
    [176, -10.5, 68, 11, 12],
    [-90, -7, -44, 8, 5],
    [-96, -7, 44, 8, 5],
  ];
  const deckProbe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 6);
  for (const [bx, by, bz, r, count] of benchClusters) {
    for (let j = 0; j < count; j++) {
      const a = rand() * 6.283;
      const d = r * (0.4 + 0.6 * Math.sqrt(rand()));
      const px = bx + Math.cos(a) * d;
      const pz = bz + Math.sin(a) * d;
      if (Math.hypot(px - archX, pz - archZ) < 13) continue;
      let perch = by;
      if (bx === archX + 9) {
        deckProbe.ray.origin.set(px, by + 2, pz);
        perch = deckProbe.intersectObject(formations)[0]?.point.y ?? by;
      }
      const unit = scatterUnit(px, pz, 3);
      if (unit < 0.42) addJuniper(px, perch, pz, 0.62 + unit * 2.1);
      else stamp(stones, px, perch + 0.22, pz, 0.95 + rand() * 1.7, 0.4 + rand() * 0.75, 0.85 + rand() * 1.4, a);
    }
  }

  // Riparian cottonwoods & riverside scrub flanking the winding river channel (-140 m).
  for (let i = 0; i < 165; i++) {
    const z = rand() * 580 - 290;
    const rx = riverX(z);
    const side = rand() > 0.48 ? -1 : 1;
    // Keep East bank trees strictly between river edge and paved road shoulder.
    const offset = side < 0 ? -(8.5 + rand() * 12) : (8.2 + rand() * 4.2);
    const x = rx + offset;
    if (i % 4 === 0) addCottonwood(x, BASIN_Y - 0.3, z, 1.35 + rand() * 1.35);
    else addJuniper(x, BASIN_Y - 0.25, z, 0.75 + rand() * 0.95);
    if (i % 5 === 0) {
      stamp(stones, x + (rand() - 0.5) * 3, BASIN_Y - 0.1, z, 0.9 + rand() * 1.6, 0.45 + rand() * 0.6, 0.9 + rand() * 1.4, rand() * 6.28);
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
  const oldLowStoneCount = Math.ceil(stones.length * 0.45);
  stones.splice(oldLowStoneCount, 0, ...mainSlabs);
  stones.push(...rubble);
  const lowBoulderCount = oldLowStoneCount + mainSlabs.length;

  function makeInstanced(geo, mat, list, name) {
    ensureWorldUvs(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    mesh.name = name;
    // Slickrock is the one arena with shadow maps on, and only `floor` / `butteCliff` were
    // enrolled: ~300 boulders, ~120 juniper lobes, the trunks and the road posts sat in the
    // sun with nothing under them. Both flags cost one extra draw into the (one-time,
    // `shadow.autoUpdate = false`) depth map and nothing per frame.
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (let i = 0; i < list.length; i++) mesh.setMatrixAt(i, list[i]);
    mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
    ownedGeometries.push(geo);
    return mesh;
  }

  const talusRed = material(0xa85f44, 0.96);
  const boulderMesh = makeInstanced(new THREE.DodecahedronGeometry(1, 0), talusRed, stones, "slickrock-talus-boulders");
  const juniperMesh = makeInstanced(new THREE.IcosahedronGeometry(1, 0), material(0x465536, 0.93), juniperFoliage, "slickrock-junipers");
  const cottonMesh = makeInstanced(new THREE.IcosahedronGeometry(1, 1), material(0x698242, 0.89), cottonwoodFoliage, "slickrock-cottonwoods");
  const trunkMesh = makeInstanced(new THREE.CylinderGeometry(0.65, 1.0, 1.0, 5), material(0x5a4534, 0.95), trunks, "slickrock-trunks");
  const postMesh = makeInstanced(new THREE.BoxGeometry(1, 1, 1), material(0x8c877c, 0.85), postMatrices, "slickrock-road-posts");

  const fullBoulderCount = stones.length;
  const fullJuniperCount = juniperFoliage.length;
  const fullCottonCount = cottonwoodFoliage.length;
  const fullTrunkCount = trunks.length;

  // ===== 9. Close-Range Cap Tinajas (Potholes) with Damp Silt Basins & Pale Caliche Mineral Rims =====
  const marks = [];
  const tint = [];
  const patches = [];
  const pColor = new THREE.Color();
  const capRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const capHits = [];
  for (let group = 0; group < 14; group++) {
    const a = group * 2.39996;
    const r = group % 4 === 0 ? 10 : 16.5 + rand() * 9.5;
    const gx = Math.cos(a) * r;
    const gz = Math.sin(a) * r * 0.86;
    for (let j = 0; j < 2; j++) {
      const cx = gx + (rand() - 0.5) * 2.2;
      const cz = gz + (rand() - 0.5) * 1.9;
      const len = 0.48 + rand() * 1.05;
      const wid = len * (0.46 + 0.24 * rand());
      const phase = rand() * 6.28;
      const start = marks.length / 3;
      const steps = 20;
      const rings = [
        [0, 0.04, 0.68, 0x24302b],
        [1, 0.56, 0.62, 0x33403a],
        [2, 0.74, 0.70, 0x4a5a50],
        [3, 0.87, 0.48, 0xead8bb],
        [4, 1.0, 0.0, 0xd8ad88],
      ];
      for (const [band, radFrac, alpha, hex] of rings) {
        pColor.setHex(hex);
        for (let k = 0; k < steps; k++) {
          const ang = (k * Math.PI * 2) / steps;
          const wobble = 1 + 0.13 * Math.sin(ang * 3 + phase) + 0.08 * Math.cos(ang * 5 - phase);
          const xx = cx + len * Math.cos(ang) * radFrac * wobble;
          const zz = cz + wid * Math.sin(ang) * radFrac * wobble;
          capRay.ray.origin.set(xx, 8, zz);
          capHits.length = 0;
          capRay.intersectObject(floor, false, capHits);
          const yy = capHits[0]?.point.y ?? 0;
          marks.push(xx, yy, zz);
          tint.push(pColor.r, pColor.g, pColor.b, alpha * 0.66);
          if (band > 0) {
            const here = start + band * steps + k;
            const next = start + band * steps + ((k + 1) % steps);
            patches.push(here - steps, next, here, here - steps, next - steps, next);
          }
        }
      }
    }
  }
  const pocketGeo = new THREE.BufferGeometry();
  pocketGeo.setAttribute("position", new THREE.Float32BufferAttribute(marks, 3));
  pocketGeo.setAttribute("color", new THREE.Float32BufferAttribute(tint, 4));
  pocketGeo.setIndex(patches);
  pocketGeo.computeVertexNormals();
  const mineralMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // Matte on purpose: the pockets sit in the desert environment map, and a wet sheen
    // here mirrors the blue sky into pale slate blobs instead of reading as water.
    roughness: 0.68,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -10,
  });
  weather(mineralMat, { isCap: true, normalScale: 0.55 });
  extras.push(mineralMat);
  const tinajas = place(pocketGeo, mineralMat);
  tinajas.name = "slickrock-tinajas";

  // ===== 10. River Current Shader (Longitudinal Flow Streaks + Gentle Sun Glint) =====
  const flow = { value: 0 };
  const riverMat = river.material;
  riverMat.fog = false;
  riverMat.customProgramCacheKey = () => "slickrock-river-current";
  riverMat.onBeforeCompile = (shader) => {
    shader.uniforms.riverFlow = flow;
    shader.uniforms.uSlickrockSun = { value: sunDirection };
    shader.vertexShader = "varying vec2 channelUv;\nvarying vec3 canyonPoint;\n"
      + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        channelUv = uv;
        canyonPoint = (modelMatrix * vec4(position, 1.0)).xyz;`);
    shader.fragmentShader = `varying vec2 channelUv;
      varying vec3 canyonPoint;
      uniform float riverFlow;
      uniform vec3 uSlickrockSun;
      ${AERIAL_PERSPECTIVE}\n`
      + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        float bank = smoothstep(0.01, 0.18, min(channelUv.x, 1.0 - channelUv.x));
        float along = channelUv.y * 1.3 - riverFlow;
        float wideRipple = sin(along + channelUv.x * 18.0 + sin(channelUv.x * 10.0) * 1.3);
        float fineRipple = sin(along * 3.0 - channelUv.x * 54.0 + wideRipple * 0.45);
        float detailFade = 1.0 - smoothstep(0.55, 2.8, fwidth(along * 3.0 - channelUv.x * 54.0));
        diffuseColor.rgb = mix(vec3(0.11, 0.18, 0.15), vec3(0.20, 0.32, 0.26), bank);
        diffuseColor.rgb *= 1.0 + (wideRipple * 0.06 + fineRipple * detailFade * 0.025) * bank;`)
      .replace("#include <normal_fragment_maps>", `
        vec3 channelTangent = dFdy(canyonPoint) * dFdx(channelUv.x) - dFdx(canyonPoint) * dFdy(channelUv.x);
        vec3 flowAxis = normalize(channelTangent * sign(channelTangent.z) + vec3(0.0, 0.0, 1e-7));
        vec3 across = vec3(flowAxis.z, 0.0, -flowAxis.x);
        vec3 waterNormal = normalize(vec3(0.0, 1.0, 0.0) + bank * (
          flowAxis * wideRipple * 0.032 + across * fineRipple * detailFade * 0.023));
        normal = normalize(mat3(viewMatrix) * waterNormal);`)
      .replace("#include <opaque_fragment>", `
        vec3 viewDir = normalize(cameraPosition - canyonPoint);
        float fresnel = 0.02 + 0.62 * pow(1.0 - clamp(dot(viewDir, waterNormal), 0.0, 1.0), 5.0);
        float glint = pow(max(0.0, dot(reflect(-uSlickrockSun, waterNormal), viewDir)), 95.0);
        outgoingLight = mix(outgoingLight, vec3(0.44, 0.58, 0.68), fresnel);
        outgoingLight += vec3(0.63, 0.48, 0.30) * (glint * bank * 0.48);
        ${AERIAL_OUTPUT}`);
  };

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
  const jeepSpecs = [];
  for (const [si, site] of jeepSites.entries()) {
    const convoy = si === 0 || si === 1 ? 2 : 1;
    for (let k = 0; k < convoy; k++) {
      const avgR = (site.rx + site.rz) / 2;
      const idx = jeepSpecs.length;
      const rig = buildJeepPose(idx % 2 === 0);
      jeepSpecs.push({
        ...site,
        ...rig,
        paintHex: jeepPaintHexes[idx % jeepPaintHexes.length],
        dir: (si + k) % 2 === 0 ? 1 : -1,
        phase: rand() * Math.PI * 2 + k * Math.PI,
        w: (2.6 / avgR) * (0.85 + 0.3 * rand()),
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
  const spindrift = createSlickrockSpindrift(rim, { reducedMotion });
  root.add(spindrift.mesh);
  ownedGeometries.push(spindrift.mesh.geometry);
  extras.push(spindrift.mesh.material);

  const pose = new THREE.Object3D();
  let lastTime = 0;
  function update(ms) {
    lastTime = ms;
    const t = reducedMotion ? 0 : ms * 0.001;
    flow.value = (t * 0.9) % (Math.PI * 20);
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

    // Slow desert cloud drift and sand lifting clear of the exposed outer rim.
    skyMat.uniforms.drift.value = (t * 0.0045) % 4096;
    spindrift.update(t);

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
      s.group.position.set(jp0.x, s.y + 0.04, jp0.z);
      s.group.rotation.set(
        0.05 * Math.sin(t * 0.9 + i * 1.7),
        Math.atan2(jp1.x - jp0.x, jp1.z - jp0.z),
        0.07 * Math.sin(t * 1.3 + i * 2.9),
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
    spindrift.applyQualityTier(knobs);
    const tierChanged = lowTier !== low;
    lowTier = low;
    if (tierChanged) {
      alpineMat.defines.SLICKROCK_ALPINE_SCREE = low ? 0 : 1;
      alpineMat.needsUpdate = true;
    }
    dust.visible = !reducedMotion && !low;
    jeepPaintInst.visible = !low;
    jeepTrimInst.visible = !low;
    jeepCanvasInst.visible = !low;
    jeepWheelInst.visible = !low;
    truckGroup.visible = !low;
    boulderMesh.count = low ? lowBoulderCount : fullBoulderCount;
    juniperMesh.count = low ? Math.ceil(fullJuniperCount * 0.45) : fullJuniperCount;
    cottonMesh.count = low ? Math.ceil(fullCottonCount * 0.45) : fullCottonCount;
    trunkMesh.count = low ? Math.ceil(fullTrunkCount * 0.45) : fullTrunkCount;
    postMesh.visible = !low;
    skyMat.uniforms.cloudStrength.value = low ? 0.45 : 1.0;
    if (tierChanged) update(lastTime);
  }

  update(0);

  return {
    update,
    applyQualityTier,
    dispose() {
      root.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      for (const geo of new Set(ownedGeometries)) geo.dispose();
      for (const mat of extras) mat.dispose();
      for (const tex of ownedTextures) tex.dispose();
    },
  };
}
