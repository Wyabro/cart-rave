import * as THREE from "three";

const BASIN_Y = -140;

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
 * Bakes tileable Navajo/Wingate sandstone albedo, normal, and roughness maps from
 * one causal geological heightfield (cross-bedding laminae, Voronoi fractures, wind-cut
 * grit, and desert varnish patina).
 */
function sandstoneTextureSet() {
  const size = 512;
  const albedoBytes = new Uint8Array(size * size * 4);
  const normalBytes = new Uint8Array(size * size * 4);
  const roughBytes = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);

  const random = makeRng(61277);
  const lattice = Float32Array.from({ length: 64 * 64 }, random);

  function noise(u, v, frequency) {
    const x = u * frequency;
    const y = v * frequency;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const read = (a, b) => lattice[
      ((a % frequency + frequency) % frequency) + 64 * ((b % frequency + frequency) % frequency)
    ];
    let fx = x - ix;
    let fy = y - iy;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(read(ix, iy), read(ix + 1, iy), fx),
      THREE.MathUtils.lerp(read(ix, iy + 1), read(ix + 1, iy + 1), fx),
      fy,
    );
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const swell = noise(u, v, 4);
      const mid = noise(u, v, 12);
      const grain = noise(u, v, 32);

      // Sweeping eolian cross-bedding + fine wind-carved ribs.
      const bed = v + 0.14 * swell + 0.055 * Math.sin(u * Math.PI * 2) + 0.018 * mid;
      const seam = Math.pow(0.5 + 0.5 * Math.cos(bed * 2 * Math.PI * 14), 9);
      const fine = Math.sin(bed * 2 * Math.PI * 61) * (1.8 + 4.2 * swell);

      // Polygonal slickrock joint fractures.
      const cells = 6;
      const px = u * cells + 0.16 * (grain - 0.5);
      const py = v * cells + 0.18 * (noise(u, v, 16) - 0.5);
      let nearest = 10;
      let second = 10;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = Math.floor(px) + dx;
          const cy = Math.floor(py) + dy;
          const id = (((cx % cells) + cells) % cells) + cells * (((cy % cells) + cells) % cells);
          const id2 = (id + 124) % lattice.length;
          const dist = (cx + 0.15 + 0.7 * lattice[id] - px) ** 2 + (cy + 0.15 + 0.7 * lattice[id2] - py) ** 2;
          if (dist < nearest) {
            second = nearest;
            nearest = dist;
          } else {
            second = Math.min(second, dist);
          }
        }
      }
      const fracture = Math.max(0, 1 - (second - nearest) * 62) * Math.min(1, Math.max(0, (swell - 0.30) * 5));
      const patina = Math.max(0, grain - 0.53) * Math.max(0, swell - 0.42) * 155;
      const speckle = (random() - 0.5) * 12;

      const idx = y * size + x;
      const hVal = 0.5
        + (swell - 0.5) * 0.22
        + (mid - 0.5) * 0.12
        + (grain - 0.5) * 0.08
        + fine * 0.018
        - seam * 0.22
        - fracture * 0.48;
      heightField[idx] = hVal;

      const pigment = -42 * fracture - patina + 32 * (swell - 0.5) + 18 * (grain - 0.5) - 11 * seam + fine + speckle;
      const i = 4 * idx;
      albedoBytes[i] = Math.min(255, Math.max(0, Math.round(234 + pigment * 0.62)));
      albedoBytes[i + 1] = Math.min(255, Math.max(0, Math.round(218 + pigment * 0.94)));
      albedoBytes[i + 2] = Math.min(255, Math.max(0, Math.round(202 + pigment * 1.08)));
      albedoBytes[i + 3] = 255;

      // Polished slickrock crests are slightly smoother (~0.66), cracks & grit rough (~0.96).
      const rough = Math.min(0.98, Math.max(0.62, 0.78 - 0.08 * swell + 0.14 * fracture + 0.07 * seam + 0.06 * (grain - 0.5)));
      const rByte = Math.round(rough * 255);
      roughBytes[i] = rByte;
      roughBytes[i + 1] = rByte;
      roughBytes[i + 2] = rByte;
      roughBytes[i + 3] = 255;
    }
  }

  // Sobel height -> tangent-space normal map.
  const hAt = (x, y) => heightField[((y + size) % size) * size + ((x + size) % size)];
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = hAt(x + 1, y) - hAt(x - 1, y);
      const dy = hAt(x, y + 1) - hAt(x, y - 1);
      const nx = -dx * strength;
      const ny = dy * strength;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = 4 * (y * size + x);
      normalBytes[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      normalBytes[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      normalBytes[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      normalBytes[i + 3] = 255;
    }
  }

  const makeTex = (bytes, isSrgb) => {
    const tex = new THREE.DataTexture(bytes, size, size);
    if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: makeTex(albedoBytes, true),
    normalMap: makeTex(normalBytes, false),
    roughnessMap: makeTex(roughBytes, false),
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
 * Builds the carved 3D canyon escarpment, directional La Sal Mountains,
 * open western red canyon country, hero Moab formations, river road + pickup,
 * riparian cottonwoods, cliff junipers, tinaja potholes, soaring birds, and Moab sky.
 *
 * @param {THREE.Group} root
 * @param {{
 *   floor: THREE.Mesh,
 *   butteCliff: THREE.Mesh,
 *   basin: THREE.Mesh,
 *   river: THREE.Mesh,
 *   rim: THREE.Vector3[],
 *   waterY: number,
 *   upperLedgeSpots: Array<{ x: number, y: number, z: number, angle: number }>,
 *   lowerLedgeSpots: Array<{ x: number, y: number, z: number, angle: number }>,
 *   sampleCapY: (x: number, z: number) => number,
 *   riverX: (z: number) => number,
 *   roadX: (z: number) => number,
 *   routeEndZ: number,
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
    sampleCapY,
    riverX,
    roadX,
    routeEndZ,
  } = ctx;

  const texSet = sandstoneTextureSet();
  const extras = [];
  const ownedGeometries = [];
  const ownedTextures = [texSet.map, texSet.normalMap, texSet.roughnessMap];

  const rand = makeRng(17031);

  /**
   * Injects continuous world-space sandstone cross-bedding, strata bands, vertical
   * manganese desert varnish streaks, overhang darkening, and sun-bleached cap lips.
   */
  function weather(material, opts = {}) {
    const isCap = opts.isCap === true;
    const isBasin = opts.isBasin === true;
    material.map = texSet.map;
    material.normalMap = texSet.normalMap;
    material.normalScale = new THREE.Vector2(opts.normalScale ?? 1.15, opts.normalScale ?? 1.15);
    material.roughnessMap = texSet.roughnessMap;
    material.customProgramCacheKey = () => `slickrock-geo-${isCap ? "cap" : isBasin ? "basin" : "cliff"}`;
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 canyonPoint;\nvarying vec3 canyonNormal;\n"
        + shader.vertexShader.replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\ncanyonPoint=(modelMatrix*vec4(transformed,1.)).xyz;\ncanyonNormal=normalize(mat3(modelMatrix)*normal);",
        );
      shader.fragmentShader = "varying vec3 canyonPoint;\nvarying vec3 canyonNormal;\n"
        + shader.fragmentShader.replace("#include <map_fragment>", `
          vec3 p = canyonPoint;
          vec3 wn = normalize(canyonNormal);
          float strataTilt = p.x * 0.022 + p.z * 0.013 + 0.14 * sin(p.x * 0.042) * cos(p.z * 0.042);
          float layer = p.y * 0.165 + strataTilt;
          vec3 face = texture2D(map, vec2((p.x * 0.65 + p.z * 0.78) * 0.056, layer)).rgb;
          vec3 cap = texture2D(map, vec2(p.x * 0.029 + p.z * 0.014, p.z * 0.030 + p.y * 0.04 + 0.11 * sin(p.x * 0.075))).rgb;
          float top = smoothstep(0.40, 0.80, abs(wn.y));
          vec3 grit = texture2D(map, p.xz * 0.34 + vec2(0.21, 0.48)).rgb;

          // Continuous geological strata hues across cliffs, formations, and floor.
          float bandA = 0.5 + 0.5 * sin(layer * 6.28318 * 1.4);
          float bandB = pow(0.5 + 0.5 * cos(layer * 6.28318 * 0.55 + 1.1), 5.0);
          vec3 strataTint = mix(vec3(0.89, 0.76, 0.69), vec3(1.10, 1.02, 0.94), bandA);
          strataTint = mix(strataTint, vec3(0.79, 0.57, 0.49), bandB * 0.55);

          // Vertical manganese desert varnish streaks on sheer rock walls.
          float steep = 1.0 - smoothstep(0.22, 0.68, abs(wn.y));
          float chute = sin(p.x * 0.29 + p.z * 0.24 + 2.4 * sin(p.x * 0.065 - p.z * 0.055));
          float streakNoise = 0.5 + 0.5 * sin(p.x * 1.15 - p.z * 0.92 + sin(p.y * 0.09) * 0.7);
          float varnish = smoothstep(0.46, 0.95, chute) * streakNoise * steep;
          vec3 varnishTint = vec3(mix(1.0, 0.54, varnish * 0.68), mix(1.0, 0.50, varnish * 0.68), mix(1.0, 0.56, varnish * 0.65));

          // Undercut overhang crevice occlusion.
          float overhangShade = mix(0.66, 1.0, smoothstep(-0.38, 0.25, wn.y));

          vec3 geo = mix(face, cap, top) * (0.82 + 0.28 * grit) * strataTint * varnishTint * overhangShade;
          ${isCap ? `
          // Sun-bleached pale mineral lip & subtle cross-axis slickrock wear paths.
          float ellipR = length(vec2(p.x / 33.0, p.z / 29.0));
          float lipBleach = smoothstep(0.87, 0.985, ellipR);
          float bankSlope = smoothstep(0.35, 0.92, abs(p.x) / 33.0) * smoothstep(0.5, 0.0, abs(p.z) / 29.0);
          float approachWear = exp(-pow(min(abs(p.x), abs(p.z)) * 0.22, 2.0)) * smoothstep(26.0, 8.0, length(p.xz));
          geo *= mix(vec3(1.0), vec3(1.15, 1.09, 1.00), lipBleach * 0.48 + bankSlope * 0.08);
          geo *= mix(vec3(1.0), vec3(1.07, 1.04, 0.98), approachWear * 0.24);
          ` : ""}
          ${isBasin ? `
          // Soften vertical band contrast on low-slope desert gravel floor.
          geo = mix(geo, cap * (0.86 + 0.22 * grit), 0.55);
          ` : ""}
          diffuseColor.rgb *= geo;
        `);
    };
  }

  weather(floor.material, { isCap: true, normalScale: 1.0 });
  weather(butteCliff.material, { normalScale: 1.35 });
  weather(basin.material, { isBasin: true, normalScale: 0.75 });

  function material(color, roughness = 0.94) {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
    extras.push(m);
    return m;
  }

  const wingateRed = material(0xc67855, 0.93);
  weather(wingateRed, { normalScale: 1.3 });
  const navajoBuff = material(0xe0a57c, 0.91);
  weather(navajoBuff, { normalScale: 1.15 });
  const chinleVar = material(0xb1674c, 0.95);
  weather(chinleVar, { normalScale: 1.2 });

  function place(geo, mat, x = 0, y = 0, z = 0) {
    ensureWorldUvs(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    root.add(m);
    ownedGeometries.push(geo);
    return m;
  }

  // ===== 1. Fractured Rim Buttress Columns tucked cleanly under the physics lip =====
  // Guarantees dramatic fractured cliff relief and vertical rock joints without protruding beyond rim.
  const buttressGeos = [];
  for (let i = 0; i < rim.length; i += 2) {
    const r0 = rim[i];
    const r1 = rim[(i + 1) % rim.length];
    const mid = r0.clone().lerp(r1, 0.5);
    const angle = Math.atan2(mid.z, mid.x);
    const h = 14 + (i % 3) * 5.0 + rand() * 5.5;
    const rad = 1.9 + rand() * 1.4;
    const colGeo = new THREE.CylinderGeometry(rad * 0.65, rad * 1.18, h, 7, 3);
    const pos = colGeo.getAttribute("position");
    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v);
      const vy = pos.getY(v);
      const vz = pos.getZ(v);
      const jag = 0.86 + 0.24 * Math.sin(vx * 1.5 + vy * 0.35 + i);
      pos.setXYZ(v, vx * jag, vy, vz * jag);
    }
    colGeo.computeVertexNormals();
    const inset = 0.92;
    const bx = mid.x * inset;
    const bz = mid.z * inset;
    const by = mid.y - 1.35 - h * 0.5;
    colGeo.rotateY(angle + rand() * 0.5);
    colGeo.translate(bx, by, bz);
    buttressGeos.push(colGeo);
  }
  if (buttressGeos.length) {
    // Merge into one draw call for zero overhead.
    const mergedPos = [];
    const mergedNorm = [];
    const mergedUv = [];
    const mergedIdx = [];
    let offset = 0;
    for (const g of buttressGeos) {
      const p = g.getAttribute("position");
      const n = g.getAttribute("normal");
      const u = g.getAttribute("uv");
      const ix = g.getIndex();
      for (let k = 0; k < p.count; k++) {
        mergedPos.push(p.getX(k), p.getY(k), p.getZ(k));
        mergedNorm.push(n.getX(k), n.getY(k), n.getZ(k));
        mergedUv.push(u.getX(k), u.getY(k));
      }
      if (ix) {
        for (let k = 0; k < ix.count; k++) mergedIdx.push(ix.getX(k) + offset);
      }
      offset += p.count;
      g.dispose();
    }
    const cragGeo = new THREE.BufferGeometry();
    cragGeo.setAttribute("position", new THREE.Float32BufferAttribute(mergedPos, 3));
    cragGeo.setAttribute("normal", new THREE.Float32BufferAttribute(mergedNorm, 3));
    cragGeo.setAttribute("uv", new THREE.Float32BufferAttribute(mergedUv, 2));
    cragGeo.setIndex(mergedIdx);
    const crags = place(cragGeo, wingateRed, 0, 0, 0);
    crags.name = "slickrock-rim-buttresses";
  }

  // ===== 2. Midground Orientation Landmarks (Unique Moab Formations) =====
  // Helper builds stratified angular pedestals/spires with faceted flutes and flared bases.
  function buildFormation(x, y, z, profile, opts = {}) {
    const sides = opts.sides ?? 16;
    const stretchX = opts.stretchX ?? 1;
    const stretchZ = opts.stretchZ ?? 1;
    const rotY = opts.rotY ?? 0;
    const phase = opts.phase ?? rand() * 6.28;
    const tiltX = opts.tiltX ?? 0;
    const flute = opts.flute ?? 0.08;
    const pts = [];
    const idx = [];
    for (let j = 0; j < profile.length; j++) {
      const [h, rad] = profile[j];
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides;
        const facet = 1
          + flute * 1.15 * Math.abs(Math.sin(a * 2.5 + phase))
          + flute * 0.75 * Math.cos(a * 5 - j * 0.18 + phase)
          - flute * 0.55;
        const r = rad * facet;
        const px = r * Math.cos(a) * stretchX + h * tiltX;
        const pz = r * Math.sin(a) * stretchZ;
        const py = h + 0.22 * Math.sin(a * 3 + phase);
        pts.push(px, py, pz);
        if (j > 0) {
          const k = j * sides + i;
          const n = j * sides + ((i + 1) % sides);
          idx.push(k - sides, k, n, k - sides, n, n - sides);
        }
      }
    }
    // Cap top polygon cleanly.
    const start = (profile.length - 1) * sides;
    for (let i = 1; i < sides - 1; i++) {
      idx.push(start, start + i + 1, start + i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    geo.setIndex(idx);
    geo.rotateY(rotY);
    geo.computeVertexNormals();
    ensureWorldUvs(geo, 0.04);
    const m = place(geo, opts.mat ?? wingateRed, x, y, z);
    if (opts.scale) m.scale.setScalar(opts.scale);
    return m;
  }

  // NE Landmark: Sculpted 3D Natural Sandstone Arch perched clear East of the river & road.
  const archX = 150;
  const archZ = -124;
  const archMesa = buildFormation(archX, BASIN_Y, archZ, [
    [0, 44], [24, 38], [50, 32], [56, 33], [88, 28], [94, 29],
    [122, 26], [136, 25], [142.8, 24.5], [144.2, 22.5],
  ], { stretchX: 1.16, stretchZ: 0.66, rotY: -0.58, mat: wingateRed, sides: 14, flute: 0.12 });
  archMesa.name = "slickrock-arch-pedestal";

  {
    // Irregular sandstone span above the eastern river bend.
    const archPts = [];
    const archIdx = [];
    const segsU = 48;
    const segsV = 16;
    // A thick uphill pier supports a leaning blade with a thin, off-center crown.
    const spine = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-20, -2, -1), new THREE.Vector3(-15, 8, -2),
      new THREE.Vector3(-12, 17, -3.5), new THREE.Vector3(-5, 24, -4),
      new THREE.Vector3(4, 25, -1), new THREE.Vector3(11, 20, 2),
      new THREE.Vector3(16, 12, 4), new THREE.Vector3(17, 3, 5),
      new THREE.Vector3(21, -2, 7),
    ]);
    for (let u = 0; u <= segsU; u++) {
      const t = u / segsU;
      const center = spine.getPoint(t);
      const tangent = spine.getTangent(t);
      const normal = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const across = new THREE.Vector3().crossVectors(tangent, normal).normalize();
      const leftFoot = (1 - t) ** 3;
      const rightFoot = t ** 7;
      const wRadial = 1.55 + 6.9 * leftFoot + 2.5 * rightFoot + 0.32 * Math.sin(t * 23);
      const wDepth = 2.2 + 6.2 * leftFoot + 3.35 * rightFoot + 0.5 * Math.cos(t * 17);
      for (let v = 0; v < segsV; v++) {
        const phi = (v / segsV) * Math.PI * 2;
        const facet = 1 + 0.18 * Math.abs(Math.sin(phi * 2 + u * 0.5)) + 0.09 * Math.cos(phi * 5 - u * 0.4) - 0.07;
        // Flatten outer crown slightly like eroded horizontal caprock strata.
        const capFlatten = Math.cos(phi) > 0.35 && Math.abs(t - 0.5) < 0.34 ? 0.68 : 1.0;
        const cr = Math.cos(phi) * wRadial * facet * capFlatten;
        const cz = Math.sin(phi) * wDepth * facet;
        archPts.push(center.x + normal.x * cr + across.x * cz,
          center.y + normal.y * cr + across.y * cz, center.z + across.z * cz);
        if (u > 0) {
          const cur = u * segsV + v;
          const nxt = u * segsV + ((v + 1) % segsV);
          archIdx.push(cur - segsV, nxt, cur, cur - segsV, nxt - segsV, nxt);
        }
      }
    }
    const archGeo = new THREE.BufferGeometry();
    archGeo.setAttribute("position", new THREE.Float32BufferAttribute(archPts, 3));
    archGeo.setIndex(archIdx);
    archGeo.rotateY(-0.58);
    archGeo.computeVertexNormals();
    ensureWorldUvs(archGeo, 0.06);
    const arch = place(archGeo, navajoBuff, archX, 3.0, archZ);
    arch.name = "slickrock-hero-arch";
  }

  // NW Landmark: Balanced Rock Monolith (angular fluted pedestal + tight eroded neck + slab cap).
  const balancedBase = buildFormation(-122, BASIN_Y, -106, [
    [0, 50], [26, 40], [54, 32], [60, 33], [92, 24], [98, 25],
    [126, 16], [136, 13.5], [142, 12.2],
  ], { stretchX: 1.08, stretchZ: 0.9, rotY: 0.7, mat: wingateRed, sides: 10, flute: 0.14 });
  balancedBase.name = "slickrock-balanced-pedestal";

  const balancedNeck = buildFormation(-122, 1.5, -106, [
    [0, 11.2], [4.5, 8.2], [9.0, 4.6], [12.5, 2.9], [15.0, 2.5], [17.0, 3.2],
  ], { stretchX: 0.92, stretchZ: 0.85, rotY: 0.4, mat: chinleVar, sides: 10, flute: 0.12 });
  balancedNeck.name = "slickrock-balanced-neck";

  const balancedCap = buildFormation(-121.2, 17.5, -105.5, [
    [0, 3.6], [1.8, 9.2], [5.2, 11.4], [8.8, 10.6], [11.2, 8.6], [12.4, 5.4],
  ], { stretchX: 1.28, stretchZ: 0.86, rotY: -0.35, tiltX: -0.14, mat: navajoBuff, sides: 8, flute: 0.15 });
  balancedCap.name = "slickrock-balanced-rock";

  // SW Landmark: Cathedral Row of 4 Slab Sandstone Fins (angular flat-crested blades, not bullet cones).
  const finBench = buildFormation(-128, BASIN_Y, 76, [
    [0, 66], [26, 54], [54, 44], [58, 46], [92, 34], [98, 36], [128, 28], [132, 30],
  ], { stretchX: 1.32, stretchZ: 0.84, rotY: 0.46, mat: wingateRed, sides: 18 });
  finBench.name = "slickrock-fins-bench";

  /**
   * Builds a genuine weathered Navajo sandstone fin blade: thin, tall, jagged notched
   * crest along the blade length with horizontal strata steps (not a tapered cylinder).
   */
  function buildSandstoneFin(fx, fy, fz, length, thick, height, yaw, mat, seedOffset) {
    const segL = 12;
    const rows = 5;
    const xyz = [];
    const idx = [];
    const ring = segL * 2;
    for (let r = 0; r < rows; r++) {
      const vt = r / (rows - 1);
      const yBase = vt * height;
      const halfThick = thick * (0.55 - 0.18 * vt + 0.06 * Math.sin(vt * 7 + seedOffset));
      const halfLen = length * (0.52 - 0.14 * Math.pow(vt, 1.8));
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
          const zLoc = sSign * halfThick * (0.85 + 0.22 * Math.sin(u * 5 + r + seedOffset));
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
    const topStart = (rows - 1) * ring;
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
    return place(geo, mat, fx, fy, fz);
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

  // SE Landmark: Angular Castleton-Style Wingate Spire clear East of the river & road.
  const seBench = buildFormation(176, BASIN_Y, 68, [
    [0, 44], [28, 36], [58, 29], [64, 30], [96, 23], [102, 24], [130, 18],
  ], { stretchX: 1.06, stretchZ: 0.9, rotY: 0.28, mat: wingateRed, sides: 10, flute: 0.14 });
  seBench.name = "slickrock-spire-bench";

  const seSpire = buildFormation(176, -10.5, 68, [
    [0, 14.2], [9, 9.8], [18, 8.6], [24, 9.1], [32, 7.5], [39, 7.7], [43, 6.8], [44, 5.2],
  ], { stretchX: 0.96, stretchZ: 0.72, rotY: 0.48, mat: navajoBuff, sides: 8, flute: 0.18 });
  seSpire.name = "slickrock-castleton-spire";

  // West Flank Gorge Turrets: flat-topped tabular Wingate spurs framing approaches cleanly.
  const westFinN = buildFormation(-90, BASIN_Y, -44, [
    [0, 38], [32, 29], [64, 23], [70, 24], [106, 18], [112, 19], [126, 16], [131, 14.5], [133, 12.8],
  ], { stretchX: 1.0, stretchZ: 0.72, rotY: 0.25, mat: wingateRed, sides: 8, flute: 0.15 });
  westFinN.name = "slickrock-west-window-n";

  const westFinS = buildFormation(-96, BASIN_Y, 44, [
    [0, 40], [34, 30], [68, 23], [74, 24], [108, 17], [114, 18], [127, 15], [131, 13.5], [133, 11.8],
  ], { stretchX: 0.96, stretchZ: 0.64, rotY: -0.18, mat: wingateRed, sides: 8, flute: 0.15 });
  westFinS.name = "slickrock-west-window-s";

  // ===== 3. Moab Daytime Sky Dome + Sun Halo + Drifting Clouds =====
  // Outputs linear RGB so EffectComposer's OutputPass applies ACES + sRGB once (zero bloom blowout).
  const sunDirection = new THREE.Vector3(-0.58, 0.54, 0.46).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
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

        // Linear Moab sky tones calibrated for exposure 0.54 + ACESFilmic (matches fog 0xb6cee0).
        vec3 zenith = vec3(0.06, 0.22, 0.62);
        vec3 midSky = vec3(0.22, 0.44, 0.72);
        vec3 horizon = vec3(0.46, 0.58, 0.70);
        vec3 warmDust = vec3(0.58, 0.54, 0.50);

        vec3 skyCol = mix(horizon, midSky, smoothstep(0.0, 0.22, h));
        skyCol = mix(skyCol, zenith, smoothstep(0.18, 0.72, h));

        float horizBand = exp(-abs(d.y) * 14.0);
        skyCol = mix(skyCol, warmDust, horizBand * 0.22);

        // Drifting desert cumulus clouds with warm lit tops & soft slate-blue bellies (below bloom cutoff).
        if (cloudStrength > 0.01 && d.y > 0.01) {
          vec2 uv = d.xz / (h + 0.14) * 1.42 + vec2(drift, drift * 0.24);
          float vapor = cloudFbm(uv);
          float detail = cloudFbm(uv * 2.4 + vec2(4.2, -1.9));
          float density = smoothstep(0.52, 0.72, vapor * 0.84 + detail * 0.16);
          float horizonFade = smoothstep(0.02, 0.18, h);
          vec3 cloudShadow = vec3(0.36, 0.42, 0.50);
          vec3 cloudLit = vec3(0.76, 0.74, 0.70);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.53, 0.74, vapor));
          skyCol = mix(skyCol, cloudCol, density * horizonFade * 0.85 * cloudStrength);
        }

        // Crisp desert sun disc + controlled warm atmospheric aureole.
        float sunDot = max(dot(d, sunDir), 0.0);
        skyCol += vec3(0.72, 0.58, 0.38) * (0.09 * pow(sunDot, 28.0) + 0.65 * smoothstep(0.9994, 0.9999, sunDot));

        if (d.y < 0.0) {
          skyCol = mix(skyCol, vec3(0.42, 0.34, 0.28), smoothstep(0.0, -0.18, d.y));
        }

        gl_FragColor = vec4(skyCol, 1.0);
      }
    `,
  });
  extras.push(skyMat);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
  dome.name = "slickrock-sky-dome";
  dome.scale.setScalar(545);
  dome.frustumCulled = false;
  dome.renderOrder = -100;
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

  // Multi-tier Colorado Plateau escarpment profile: Chinle talus -> vertical Wingate cliff -> Kayenta cap.
  const scarpProfile = [
    [-143, -42, 0x9e6a50],
    [-112, -31, 0xb07558],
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
    const ribs = 1.9 * Math.abs(Math.sin(a * 29 + Math.sin(a * 9))) + 0.75 * Math.sin(a * 67);

    // Flat-topped canyonlands mesa plateaus with crisp shoulder breaks rather than rounded hills.
    const p1 = THREE.MathUtils.smoothstep(Math.sin(a * 2 - 0.3), -0.15, 0.22);
    const p2 = THREE.MathUtils.smoothstep(Math.cos(a * 4 + 0.8), 0.15, 0.42);
    const notch = THREE.MathUtils.smoothstep(Math.sin(a * 5 + 0.3), 0.55, 0.88);
    const mesaCap = 5 + 9 * p1 + 6 * p2 - 12 * notch;

    const riseFrac = THREE.MathUtils.smoothstep(baseY, -142, -14);
    let height = baseY + mesaCap * riseFrac;
    height = THREE.MathUtils.lerp(height, -137 + 16 * riseFrac, gapDrop);

    const radius = 205 + headland + alcove + dr + ribs + wash * 42 + westOpen * 35;
    c.setHex(col).multiplyScalar(0.94 + 0.08 * Math.sin(a * 37 + row * 0.4));
    return [radius, THREE.MathUtils.lerp(height, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, scarpMat);
  innerEscarpment.name = "slickrock-canyon-escarpment";

  // Distant freestanding flat-topped red-rock butte visible straight through the SE wash gap!
  const washButte = buildFormation(200, BASIN_Y, 172, [
    [0, 56], [28, 46], [62, 38], [68, 40], [104, 32], [110, 34],
    [142, 28], [150, 29], [158, 26], [160, 23],
  ], { stretchX: 1.24, stretchZ: 0.8, rotY: -0.4, mat: wingateRed, sides: 10, flute: 0.14 });
  washButte.name = "slickrock-distant-wash-butte";

  // Continuous 360-degree outer canyon escarpment strictly outside midground mesas & inside La Sal foothills.
  // Sized cleanly inside the 600 m camera far plane so every summit crest & mesa remains unclipped.
  const farEastRim = terrainRing(256, 9, (a, row) => {
    const heightsEast = [-144, -102, -62, -30, -12, 2, 10, 12, 9];
    const heightsWest = [-144, -108, -74, -44, -26, -16, -10, -8, -11];
    const radii = [322, 330, 338, 344, 350, 358, 370, 388, 410];
    const cols = [0x9f6b53, 0xb07255, 0xa86148, 0xb26348, 0xc37451, 0xce835d, 0xd89970, 0xc9906b, 0xbc8869];
    const westFrac = 0.5 + 0.5 * Math.cos(a - Math.PI);
    const mesa = 5.5 * THREE.MathUtils.smoothstep(Math.sin(a * 6 + 0.5), 0.15, 0.48);
    const wave = 10 * Math.sin(a * 7 + 0.5) + 4.5 * Math.cos(a * 17);
    const baseY = THREE.MathUtils.lerp(heightsEast[row], heightsWest[row], westFrac);
    const radius = radii[row] + wave + westFrac * 14;
    const height = baseY + (row >= 5 ? mesa * (1 - 0.55 * westFrac) : 0);
    const southeastView = Math.exp(-((angDelta(a, 0.86) / 0.19) ** 2)) * 0.62;
    const westernView = Math.exp(-((angDelta(a, 3.14) / 0.23) ** 2)) * 0.36;
    const lowered = THREE.MathUtils.lerp(height, -55, (southeastView + westernView) * THREE.MathUtils.smoothstep(height, -90, -8));
    c.setHex(cols[row]).multiplyScalar(0.95 + 0.06 * Math.sin(a * 23));
    return [radius, THREE.MathUtils.lerp(lowered, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, scarpMat, { closed: true });
  farEastRim.name = "slickrock-far-east-escarpment";

  // Opposite side (West / NW / SW): Open Red Canyon Country owning the horizon!
  // Stepped distant flat-topped mesas & distant western plateau rim receding into sunlit haze.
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
      mat: mi % 2 === 0 ? wingateRed : navajoBuff,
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
    const mesaStep = 8 * THREE.MathUtils.smoothstep(Math.sin(a * 5 + 0.4), 0.1, 0.45);
    const wave = 10 * Math.cos(a * 6 - 0.4) + 4 * Math.sin(a * 19);
    const y = THREE.MathUtils.lerp(-50, heights[row] + (row > 2 ? mesaStep : 0), endFade);
    c.setHex(cols[row]).multiplyScalar(0.96 + 0.05 * Math.cos(a * 31));
    const radius = radii[row] + wave;
    return [radius, THREE.MathUtils.lerp(y, BASIN_Y - 4, routeClearance(a, radius)), c];
  }, scarpMat, { startAngle: 1.55, endAngle: 4.78, closed: false });
  farWestHorizon.name = "slickrock-west-canyon-horizon";

  // Small mesas and fins in the exposed desert beyond the rim give each
  // opening several distinct silhouettes, with room between them.
  for (const [x, z, baseY, height, radius, stretch, yaw] of [
    [237, 356, -45, 59, 44, 0.57, 0.4], [311, 363, -52, 74, 39, 0.68, -0.2],
    [287, 412, -41, 63, 23, 0.42, -0.44], [255, 443, -45, 50, 15, 0.6, 0.35],
    [-414, -62, -49, 64, 46, 0.65, -0.25], [-475, 31, -35, 61, 30, 0.72, 0.4],
    [-449, 110, -42, 53, 35, 0.55, 0.14],
  ]) {
    buildFormation(x, baseY, z, [
      [0, radius * 1.32], [height * 0.35, radius],
      [height * 0.62, radius * 0.83], [height * 0.76, radius * 0.9],
      [height * 0.96, radius * 0.73], [height, radius * 0.68],
    ], { stretchZ: stretch, rotY: yaw, mat: navajoBuff, sides: 14, flute: 0.18 });
  }

  // ===== 6. La Sal Mountains — Cohesive One-Side Alpine Cluster (East / ENE Only) =====
  // Radial shell 418..524 m stays strictly BEHIND farEastRim (410 m) AND strictly INSIDE cam.far (600 m)!
  const alpineMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  extras.push(alpineMat);
  // The snow / timber line is resolved per pixel: vertices carry a coarse snow amount,
  // and the fine rock grain texture breaks the edge into ragged patches and streaks.
  alpineMat.customProgramCacheKey = () => "slickrock-alpine-snow";
  alpineMat.onBeforeCompile = (shader) => {
    shader.vertexShader = "attribute float snow;\nattribute vec3 snowCol;\nvarying float vSnow;\nvarying vec3 vSnowCol;\n"
      + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSnow = snow;\nvSnowCol = snowCol;",
      );
    shader.fragmentShader = "varying float vSnow;\nvarying vec3 vSnowCol;\n"
      + shader.fragmentShader.replace(
        "#include <color_fragment>",
        `float edgeGrain = (texture2D(map, vMapUv * vec2(11.0, 23.0)).r + texture2D(map, vMapUv * vec2(37.0, 61.0)).r) * 0.5;
        // Grain only perturbs the transition band (zero at 0 and 1) so full snow stays solid.
        float band = 4.0 * vSnow * (1.0 - vSnow);
        float snowCover = smoothstep(0.42, 0.58, vSnow + (edgeGrain - 0.7) * 2.4 * band);
        diffuseColor.rgb *= mix(vColor.rgb, vSnowCol, snowCover);`,
      );
  };

  // Seamlessly tiling 2D rock/snow grain (periodic value-noise fbm). Tiled across the
  // sector so texel density stays fine; mipmaps + anisotropy keep steep faces stable.
  const alpineSize = 1024;
  const alpinePixels = new Uint8Array(alpineSize * alpineSize * 4);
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
      // Broad warped gullies (stretched along the slope) + isotropic fractured grain.
      const warp = 0.06 * (tileFbm(u, v, 4, 4, 91) - 0.5);
      const gully = tileFbm(u + warp, v, 14, 3, 11);
      const fractured = tileFbm(u, v + warp, 40, 40, 23);
      const scree = tileFbm(u, v, 128, 128, 47);
      const exposed = THREE.MathUtils.smoothstep(gully * 0.7 + fractured * 0.3, 0.42, 0.7);
      const value = 250 - 50 * exposed - 22 * fractured - 14 * scree;
      const offset = (y * alpineSize + x) * 4;
      alpinePixels[offset] = value;
      alpinePixels[offset + 1] = value;
      alpinePixels[offset + 2] = Math.min(255, value + 4);
      alpinePixels[offset + 3] = 255;
    }
  }
  const alpineDetail = new THREE.DataTexture(alpinePixels, alpineSize, alpineSize);
  alpineDetail.colorSpace = THREE.SRGBColorSpace;
  alpineDetail.wrapS = alpineDetail.wrapT = THREE.RepeatWrapping;
  alpineDetail.repeat.set(3, 1);
  alpineDetail.generateMipmaps = true;
  alpineDetail.magFilter = THREE.LinearFilter;
  alpineDetail.minFilter = THREE.LinearMipmapLinearFilter;
  alpineDetail.anisotropy = 8;
  alpineDetail.needsUpdate = true;
  alpineMat.map = alpineDetail;
  ownedTextures.push(alpineDetail);
  // Overlapping primary summits + shoulder sub-crests confined strictly to East/ENE sky.
  const laSalPeaks = [
    [-0.64, 66, 0.23],
    [-0.41, 98, 0.25],
    [-0.17, 122, 0.26],
    [0.08, 108, 0.24],
    [0.30, 80, 0.22],
    [0.48, 50, 0.19],
  ];
  const lasalMinA = -1.04;
  const lasalMaxA = 0.68;
  // Blue-slate range with bright snow and blue-shaded snow faces.
  const cFoothill = new THREE.Color(0x617a94);
  const cForest = new THREE.Color(0x2f4459);
  const cRock = new THREE.Color(0x5a708b);
  const cShadowRock = new THREE.Color(0x2c3c52);
  const cSnowLit = new THREE.Color(0xe0e8f0);
  const cSnowShade = new THREE.Color(0x8aa0c4);
  const cHaze = new THREE.Color(0x7f9cbf);

  const laSalMesh = terrainRing(768, 112, (a, row) => {
    const t = row / 111;
    const sectorEdge = Math.min(
      THREE.MathUtils.smoothstep(a, lasalMinA, lasalMinA + 0.34),
      1 - THREE.MathUtils.smoothstep(a, lasalMaxA - 0.34, lasalMaxA),
    );
    const bent = a + 0.048 * Math.sin(6 * a + 2.0 * t) * (1 - t) + 0.015 * Math.cos(13 * a - 2.5 * t);

    // Broad alpine arête crests + shoulder spurs: angular pyramidal ridges rather than rounded blobs.
    let summit = 0;
    let ridgeWeight = 0;
    let peakAz = 0;
    let bestWeight = 0;
    for (const [bearing, height, span] of laSalPeaks) {
      const d = Math.abs(angDelta(bent, bearing));
      const shape = 0.55 * ((d / span) ** 1.15) + 0.45 * ((d / span) ** 1.85);
      const wMain = height * Math.exp(-2.25 * shape);
      const dShoulder = Math.abs(angDelta(bent, bearing + span * 0.46));
      const wShoulder = height * 0.56 * Math.exp(-2.4 * ((dShoulder / (span * 0.72)) ** 1.65));
      const w = Math.max(wMain, wShoulder);
      if (wMain > bestWeight) {
        bestWeight = wMain;
        peakAz = angDelta(bent, bearing);
      }
      summit = Math.max(summit, w);
      ridgeWeight += w * 0.22;
    }
    summit = summit * 0.85 + Math.min(88, ridgeWeight) * 0.24;

    // Gentle asymmetric rock ribs & descending shadowed folds.
    const broadRib = 5.4 * (1 - Math.abs(Math.sin(10 * bent + 0.5))) * Math.pow(t, 1.35);
    const spur = 0.5 + 0.5 * Math.cos(34 * bent + 2.2 * Math.sin(12 * bent) + 2.4 * t);
    const fineRibs = Math.sin(76 * bent + t * 5.5) * 0.5 + Math.sin(130 * bent - 3.5 * t) * 0.25;
    const midFlankHollow = spur * Math.sin(Math.PI * t) * (1 - t * 0.68) * 14.0;

    // Broad blue foothills rise gently above red rim, dark timber folds climb flanks, snowy arêtes crown summits.
    const rise = THREE.MathUtils.smoothstep(t, 0.0, 0.34);
    const foothillLift = THREE.MathUtils.lerp(0, 56 + 22 * t, rise);
    const peakLift = summit * Math.pow(t, 0.88) + broadRib - midFlankHollow + 2.0 * Math.sin(9 * a + 2 * t);
    const h = -68 + (foothillLift + peakLift) * sectorEdge;

    const sunAspect = THREE.MathUtils.clamp(0.50 - peakAz * 2.4 - (spur - 0.5) * 0.82 + fineRibs * 0.22, 0.05, 1.0);
    const snowline = 44 + 13 * Math.sin(14 * bent) + 10 * fineRibs - 26 * spur;
    // Dark rock ribs poke through the lower snowfield; the summit caps stay unbroken.
    const ribBreak = THREE.MathUtils.smoothstep(spur, 0.55, 0.95)
      * (1 - THREE.MathUtils.smoothstep(h, snowline + 14, snowline + 42));
    const snowMask = THREE.MathUtils.smoothstep(h, snowline, snowline + 14.0) * (1 - 0.6 * ribBreak);

    const rockColor = cRock.clone().lerp(cShadowRock, 1 - sunAspect);
    const snowColor = cSnowLit.clone().lerp(cSnowShade, (1 - sunAspect) * 0.78);

    c.copy(cFoothill)
      .lerp(cForest, THREE.MathUtils.smoothstep(h, 8, 34) * (0.52 + 0.48 * spur))
      .lerp(rockColor, THREE.MathUtils.smoothstep(h, 30, 54))
      .lerp(cHaze, 0.2 * (1 - THREE.MathUtils.smoothstep(h, -10, 40)));

    c.multiplyScalar(0.90 + 0.09 * fineRibs + 0.06 * sunAspect);
    return [418 + 106 * t + 6 * Math.sin(9 * a + 2 * t), h, c, { snow: snowMask, snowColor }];
  }, alpineMat, { startAngle: lasalMinA, endAngle: lasalMaxA, closed: false, normalizedUVs: true });
  laSalMesh.name = "slickrock-lasal-mountains";

  // ===== 7. Graded River Road, Mileposts & Tiny Moving Pickup Truck =====
  const roadPoints = [];
  const roadFaces = [];
  const roadUvs = [];
  const stripes = [];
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
      if (i % 2 === 0) {
        const nextZ = z + 1.8;
        stripes.push(x, roadY + 0.04, z, roadX(nextZ), roadY + 0.04, nextZ);
      }
      if (i % 7 === 0) {
        postMatHelper.position.set(x - 2.45, roadY + 0.35, z);
        postMatHelper.scale.set(0.12, 0.7, 0.12);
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
  const asphalt = place(roadGeo, material(0x524c47, 0.92), 0, 0, 0);
  asphalt.name = "slickrock-river-road";

  const stripeMat = new THREE.LineBasicMaterial({ color: 0xe3c584 });
  extras.push(stripeMat);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(stripes, 3));
  const roadLines = new THREE.LineSegments(lineGeo, stripeMat);
  roadLines.name = "slickrock-road-stripes";
  root.add(roadLines);
  ownedGeometries.push(lineGeo);

  // Miniature multi-part desert pickup truck (crimson body, cream cab roof, dark glass, 4 wheels).
  const truckGroup = new THREE.Group();
  truckGroup.name = "slickrock-pickup-truck";
  const bodyGeo = new THREE.BoxGeometry(1.45, 0.65, 3.2);
  const cabGeo = new THREE.BoxGeometry(1.32, 0.56, 1.25);
  const glassGeo = new THREE.BoxGeometry(1.35, 0.34, 1.05);
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8);
  wheelGeo.rotateZ(Math.PI / 2);
  ownedGeometries.push(bodyGeo, cabGeo, glassGeo, wheelGeo);

  const truckBodyMat = material(0xd93824, 0.42);
  const truckRoofMat = material(0xf4ecdc, 0.48);
  const glassMat = material(0x1b2630, 0.2);
  const tireMat = material(0x18181a, 0.9);

  const truckBed = new THREE.Mesh(bodyGeo, truckBodyMat);
  truckBed.position.y = 0.5;
  const truckCab = new THREE.Mesh(cabGeo, truckRoofMat);
  truckCab.position.set(0, 1.05, 0.35);
  const truckGlass = new THREE.Mesh(glassGeo, glassMat);
  truckGlass.position.set(0, 1.0, 0.4);
  truckGroup.add(truckBed, truckCab, truckGlass);

  const truckWheels = [];
  for (const [wx, wz] of [[-0.7, 0.95], [0.7, 0.95], [-0.7, -0.95], [0.7, -0.95]]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, 0.28, wz);
    truckGroup.add(wheel);
    truckWheels.push(wheel);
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

  // Plant Utah junipers & angular talus boulders naturally on the upper cliff ledge pockets.
  for (let i = 0; i < upperLedgeSpots.length; i++) {
    const spot = upperLedgeSpots[i];
    const bScale = 0.48 + rand() * 0.85;
    stamp(stones, spot.x, spot.y + bScale * 0.28, spot.z, bScale * 1.35, bScale * 0.55, bScale, rand() * 6.28);
    if (i % 3 === 0) {
      addJuniper(spot.x, spot.y - 0.12, spot.z, 0.68 + rand() * 0.48);
    }
  }

  // Plant fractured talus slabs on the lower 200-ft rock shelf pockets.
  for (let i = 0; i < lowerLedgeSpots.length; i++) {
    const spot = lowerLedgeSpots[i];
    const bScale = 0.72 + rand() * 1.2;
    stamp(stones, spot.x, spot.y + bScale * 0.28, spot.z, bScale * 1.35, bScale * 0.58, bScale * 1.05, rand() * 6.28);
    if (i % 4 === 0) {
      addJuniper(spot.x, spot.y - 0.12, spot.z, 0.78 + rand() * 0.52);
    }
  }

  // Scatter junipers & boulders across outer landmark benches (keep arch window opening 100% open & west benches sparse).
  const benchClusters = [
    [archX + 9, 3.0, archZ + 13, 5, 9],
    [-122, 1.5, -106, 11, 12],
    [-128, -9.5, 76, 19, 14],
    [176, -10.5, 68, 11, 12],
    [-90, -7, -44, 8, 5],
    [-96, -7, 44, 8, 5],
  ];
  for (const [bx, by, bz, r, count] of benchClusters) {
    for (let j = 0; j < count; j++) {
      const a = rand() * 6.283;
      const d = r * (0.4 + 0.6 * Math.sqrt(rand()));
      const px = bx + Math.cos(a) * d;
      const pz = bz + Math.sin(a) * d;
      if (Math.hypot(px - archX, pz - archZ) < 13) continue;
      if (j % 3 === 0) addJuniper(px, by, pz, 0.8 + rand() * 0.9);
      else stamp(stones, px, by + 0.22, pz, 0.95 + rand() * 1.7, 0.4 + rand() * 0.75, 0.85 + rand() * 1.4, a);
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

  function makeInstanced(geo, mat, list, name) {
    ensureWorldUvs(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    mesh.name = name;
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

  // ===== 9. Close-Range Cap Tinajas (Potholes) with Pale Caliche Mineral Rims =====
  const marks = [];
  const tint = [];
  const patches = [];
  const pColor = new THREE.Color();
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
        [0, 0.04, 0.56, 0x6c4839],
        [1, 0.60, 0.52, 0x7d5747],
        [2, 0.77, 0.62, 0x624338],
        [3, 0.88, 0.36, 0xe7c6a2],
        [4, 1.0, 0.0, 0xd4a682],
      ];
      for (const [band, radFrac, alpha, hex] of rings) {
        pColor.setHex(hex);
        for (let k = 0; k < steps; k++) {
          const ang = (k * Math.PI * 2) / steps;
          const wobble = 1 + 0.13 * Math.sin(ang * 3 + phase) + 0.08 * Math.cos(ang * 5 - phase);
          const xx = cx + len * Math.cos(ang) * radFrac * wobble;
          const zz = cz + wid * Math.sin(ang) * radFrac * wobble;
          const yy = sampleCapY(xx, zz);
          marks.push(xx, yy, zz);
          tint.push(pColor.r, pColor.g, pColor.b, alpha * 0.62);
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
    roughness: 0.94,
    metalness: 0.01,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
  });
  extras.push(mineralMat);
  const tinajas = place(pocketGeo, mineralMat, 0, 0.012, 0);
  tinajas.name = "slickrock-tinajas";

  // ===== 10. River Current Shader (Longitudinal Flow Streaks + Gentle Sun Glint) =====
  const flow = { value: 0 };
  const riverMat = Array.isArray(river.material) ? river.material[0] : river.material;
  if (riverMat) {
    riverMat.onBeforeCompile = (shader) => {
      shader.uniforms.riverFlow = flow;
      shader.vertexShader = "varying vec2 channelPos;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nchannelPos=position.xz;",
      );
      shader.fragmentShader = "varying vec2 channelPos; uniform float riverFlow;\n" + shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         float meander = sin(channelPos.y * 0.085) * 1.2 + sin(channelPos.y * 0.21 + 1.4) * 0.45;
         float threadA = 0.5 + 0.5 * sin(channelPos.x * 1.35 + meander + sin(channelPos.y * 0.055 - riverFlow * 0.55) * 1.8);
         float threadB = 0.5 + 0.5 * sin(channelPos.x * 2.65 - meander * 0.7 + channelPos.y * 0.11 - riverFlow * 0.9);
         float streak = smoothstep(0.18, 0.92, threadA * 0.62 + threadB * 0.38);
         float silkShimmer = pow(threadB, 6.0) * (0.5 + 0.5 * sin(channelPos.y * 0.07 - riverFlow * 0.4));
         diffuseColor.rgb = mix(vec3(0.20, 0.36, 0.31), vec3(0.31, 0.46, 0.39), streak);
         diffuseColor.rgb += vec3(0.06, 0.075, 0.06) * silkShimmer;`,
      );
    };
  }

  // ===== 11a. Rock crawlers: lifted jeeps exploring the flat mesa tops =====
  const jeepHull = new THREE.BoxGeometry(1.5, 0.55, 2.6);
  const jeepHood = new THREE.BoxGeometry(1.3, 0.34, 0.95);
  const jeepSkid = new THREE.BoxGeometry(1.15, 0.3, 2.5);
  const jeepGlass = new THREE.BoxGeometry(1.3, 0.42, 0.06);
  const jeepPost = new THREE.BoxGeometry(0.08, 0.8, 0.08);
  const jeepRail = new THREE.BoxGeometry(0.08, 0.08, 1.85);
  const jeepRoofBar = new THREE.BoxGeometry(1.45, 0.08, 0.08);
  const jeepFender = new THREE.BoxGeometry(0.4, 0.08, 1.0);
  const jeepCanvas = new THREE.BoxGeometry(1.5, 0.06, 1.95);
  const jeepLightBar = new THREE.BoxGeometry(0.95, 0.09, 0.12);
  const jeepTire = new THREE.CylinderGeometry(0.46, 0.46, 0.36, 10);
  jeepTire.rotateZ(Math.PI / 2);
  const jeepHub = new THREE.CylinderGeometry(0.2, 0.2, 0.4, 6);
  jeepHub.rotateZ(Math.PI / 2);
  const jeepSpare = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 10);
  jeepSpare.rotateX(Math.PI / 2);
  ownedGeometries.push(
    jeepHull, jeepHood, jeepSkid, jeepGlass, jeepPost, jeepRail, jeepRoofBar, jeepFender,
    jeepCanvas, jeepLightBar, jeepTire, jeepHub, jeepSpare,
  );

  const jeepTireMat = material(0x151515, 0.95);
  const jeepCageMat = material(0x1d1d20, 0.6);
  const jeepGlassMat = material(0x24323d, 0.2);
  const jeepHubMat = material(0xb9b9b4, 0.5);
  const jeepCanvasMat = material(0xcdb78c, 0.97);
  const jeepLightMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4 });
  extras.push(jeepLightMat);
  const jeepPaints = [0xc9441f, 0x3f6a8a, 0xd8b23a, 0x4e6b3a, 0xb02a2a, 0xe8e4d8, 0x6a4a8a, 0x2f2f33]
    .map((c) => material(c, 0.55));

  const crawlers = new THREE.Group();
  crawlers.name = "slickrock-rock-crawlers";
  root.add(crawlers);

  function buildJeep(paint, hasCanvasTop) {
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    const add = (geo, mat, x, y, z, rx = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      g.add(m);
      return m;
    };
    add(jeepSkid, jeepCageMat, 0, 0.62, 0);
    add(jeepHull, paint, 0, 0.98, -0.1);
    add(jeepHood, paint, 0, 1.14, 1.42);
    add(jeepGlass, jeepGlassMat, 0, 1.55, 0.7, -0.28);
    for (const sx of [-0.68, 0.68]) {
      add(jeepPost, jeepCageMat, sx, 1.62, 0.72);
      add(jeepPost, jeepCageMat, sx, 1.62, -1.15);
      add(jeepRail, jeepCageMat, sx, 2.02, -0.22);
      add(jeepFender, paint, sx * 1.4, 1.02, 1.0);
      add(jeepFender, paint, sx * 1.4, 1.02, -1.0);
    }
    add(jeepRoofBar, jeepCageMat, 0, 2.02, 0.72);
    add(jeepRoofBar, jeepCageMat, 0, 2.02, -1.15);
    add(jeepLightBar, jeepLightMat, 0, 2.12, 0.72);
    if (hasCanvasTop) add(jeepCanvas, jeepCanvasMat, 0, 2.08, -0.22);
    add(jeepSpare, jeepTireMat, 0, 1.3, -1.52);
    const wheels = [];
    for (const [wx, wz] of [[-0.98, 1.0], [0.98, 1.0], [-0.98, -1.0], [0.98, -1.0]]) {
      const wheel = new THREE.Group();
      wheel.position.set(wx, 0.46, wz);
      wheel.add(new THREE.Mesh(jeepTire, jeepTireMat), new THREE.Mesh(jeepHub, jeepHubMat));
      g.add(wheel);
      wheels.push(wheel);
    }
    g.scale.setScalar(2);
    crawlers.add(g);
    return { group: g, wheels };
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
      const rig = buildJeep(jeepPaints[idx % jeepPaints.length], idx % 2 === 0);
      jeepSpecs.push({
        ...site,
        ...rig,
        dir: (si + k) % 2 === 0 ? 1 : -1,
        phase: rand() * Math.PI * 2 + k * Math.PI,
        w: (2.6 / avgR) * (0.85 + 0.3 * rand()),
      });
    }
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
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    out.x = s.cx + lx * c + lz * sn;
    out.z = s.cz - lx * sn + lz * c;
  }

  // ===== 11b. Circling canyon hawks and ravens (articulated, banking, flapping) =====
  const hawkPale = new THREE.Color(0xd8c4a4);
  const hawkDark = new THREE.Color(0x30241c);
  const ravenPale = new THREE.Color(0x2a2a31);
  const ravenDark = new THREE.Color(0x0d0d11);

  // Planar feather outline [x, z, darkness 0..1, y]; fanned from a centre point.
  function featherFan(outline, center, pale, dark) {
    const pos = [center[0], 0, center[1]];
    const col = [pale.r, pale.g, pale.b];
    for (const [x, z, d, y] of outline) {
      pos.push(x, y ?? 0, z);
      const c = pale.clone().lerp(dark, d);
      col.push(c.r, c.g, c.b);
    }
    const idx = [];
    for (let i = 1; i <= outline.length; i++) idx.push(0, i, i === outline.length ? 1 : i + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    ownedGeometries.push(geo);
    return geo;
  }

  // Right wing, +x outward, +z forward. Inner wing = arm + secondaries.
  const innerOutline = [
    [0, 0.34, 0, 0], [0.55, 0.36, 0, 0.02], [1.0, 0.3, 0.1, 0.03], [1.0, -0.32, 0.55, 0.03],
    [0.7, -0.5, 0.7, 0.02], [0.35, -0.52, 0.55, 0.01], [0, -0.42, 0.2, 0],
  ];
  // Outer wing = hand with splayed primaries; pivots at the wrist.
  const outerOutline = [
    [0, 0.3, 0, 0], [0.5, 0.31, 0.1, 0], [0.95, 0.22, 0.5, -0.02], [1.2, 0.02, 1, -0.05],
    [1.0, -0.08, 0.7, -0.03], [1.12, -0.28, 1, -0.05], [0.88, -0.16, 0.7, -0.03],
    [0.96, -0.42, 1, -0.04], [0.72, -0.26, 0.65, -0.02], [0.78, -0.5, 1, -0.03],
    [0.52, -0.32, 0.6, -0.01], [0, -0.32, 0.4, 0],
  ];
  const tailGeoBird = (() => {
    const geo = featherFan(
      [[-0.1, -0.5, 0, 0], [0.1, -0.5, 0, 0], [0.24, -1.1, 0.6, 0], [0.08, -1.2, 0.8, 0],
        [0, -1.3, 0.8, 0], [-0.08, -1.2, 0.8, 0], [-0.24, -1.1, 0.6, 0]],
      [0, -0.7], new THREE.Color(0xffffff), new THREE.Color(0x8a8a8a),
    );
    return geo;
  })();

  const birdSphere = new THREE.SphereGeometry(0.5, 8, 6);
  const birdBeak = new THREE.ConeGeometry(0.04, 0.17, 5);
  birdBeak.rotateX(Math.PI / 2);
  ownedGeometries.push(birdSphere, birdBeak);

  const species = {
    hawk: {
      scale: 0.85,
      inner: featherFan(innerOutline, [0.5, -0.08], hawkPale, hawkDark),
      outer: featherFan(outerOutline, [0.5, -0.06], hawkPale, hawkDark),
      body: new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 0.95 }),
      tail: new THREE.MeshStandardMaterial({ color: 0xa4522c, roughness: 0.95, side: THREE.DoubleSide }),
      beak: new THREE.MeshStandardMaterial({ color: 0x8a7a40, roughness: 0.6 }),
      flapRate: 4.2,
      flapAmp: 0.5,
      bursty: true,
    },
    raven: {
      scale: 0.66,
      inner: featherFan(innerOutline, [0.5, -0.08], ravenPale, ravenDark),
      outer: featherFan(outerOutline, [0.5, -0.06], ravenPale, ravenDark),
      body: new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.7 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x141418, roughness: 0.8, side: THREE.DoubleSide }),
      beak: new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.5 }),
      flapRate: 8.5,
      flapAmp: 0.5,
      bursty: false,
    },
  };
  const featherMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide,
  });
  extras.push(featherMat);
  for (const sp of Object.values(species)) extras.push(sp.body, sp.tail, sp.beak);

  const birds = new THREE.Group();
  birds.name = "slickrock-canyon-birds";
  root.add(birds);

  function buildBird(kind) {
    const sp = species[kind];
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    g.scale.setScalar(sp.scale);
    const body = new THREE.Mesh(birdSphere, sp.body);
    body.scale.set(0.36, 0.3, 1.3);
    const head = new THREE.Mesh(birdSphere, sp.body);
    head.scale.setScalar(0.25);
    head.position.set(0, 0.06, 0.72);
    const beak = new THREE.Mesh(birdBeak, sp.beak);
    beak.position.set(0, 0.03, 0.9);
    const tail = new THREE.Mesh(tailGeoBird, sp.tail);
    tail.material = sp.tail;
    g.add(body, head, beak, tail);
    const wings = [];
    for (const side of [1, -1]) {
      const wingRoot = new THREE.Group();
      wingRoot.position.set(0.14 * side, 0.06, 0.18);
      wingRoot.scale.x = side;
      const inner = new THREE.Mesh(sp.inner, featherMat);
      const wrist = new THREE.Group();
      wrist.position.set(1.0, 0, 0);
      wrist.add(new THREE.Mesh(sp.outer, featherMat));
      wingRoot.add(inner, wrist);
      g.add(wingRoot);
      wings.push({ root: wingRoot, wrist });
    }
    birds.add(g);
    return { group: g, wings, sp };
  }

  const birdCount = 8;
  const flock = [];
  for (let i = 0; i < birdCount; i++) {
    flock.push(buildBird(i % 4 === 3 ? "raven" : "hawk"));
  }

  const reducedMotion = typeof window !== "undefined"
    && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  const pose = new THREE.Object3D();
  function update(ms) {
    const t = reducedMotion ? 0 : ms * 0.001;
    flow.value = (t * 0.9) % (Math.PI * 20);

    // Tiny pickup truck cruising steadily along the canyon river road (~460 ft below).
    const roadZ = ((t * 8.5 + routeEndZ - 25) % (routeEndZ * 2)) - routeEndZ;
    const rx = roadX(roadZ);
    const tangentDx = roadX(roadZ + 1) - roadX(roadZ - 1);
    const yaw = Math.atan2(tangentDx, 2);
    // Offset slightly into right-hand lane.
    truckGroup.position.set(rx + 0.85, BASIN_Y + 0.56, roadZ);
    truckGroup.rotation.y = yaw;
    for (const wheel of truckWheels) wheel.rotation.x = t * 8.5 / (0.28 * 1.38);

    // Slow desert cloud drift.
    skyMat.uniforms.drift.value = (t * 0.0045) % 4096;

    // Hawks and ravens circling on thermal loops above the gorge & arch.
    for (let i = 0; i < flock.length; i++) {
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
      group.position.set(
        orbitCenterX + radiusX * Math.cos(a),
        12 + (i % 4) * 3.8 + Math.sin(a * 2) * 1.6,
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
    }

    // Rock crawlers: slow lumpy loops across the mesa tops, bodies rocking over the terrain.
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
      const spin = t * s.w * (s.rx + s.rz) * 0.5 / 0.92;
      for (const wheel of s.wheels) wheel.rotation.x = spin;
      for (let k = 0; k < jeepDustPuffs; k++) {
        jeepXZ(s, t - 0.5 - k * 0.8, jp1);
        pose.position.set(jp1.x, s.y + 0.7 + 0.4 * k, jp1.z);
        pose.rotation.set(0, 0, 0);
        pose.scale.setScalar((0.6 + 0.3 * k) * (1 - k / 5.5) * 1.3);
        pose.updateMatrix();
        dust.setMatrixAt(i * jeepDustPuffs + k, pose.matrix);
      }
    }
    dust.instanceMatrix.needsUpdate = true;
    dust.visible = !reducedMotion && !lowTier;
  }

  function applyQualityTier(knobs) {
    const low = knobs?.skyExtras === false;
    lowTier = low;
    dust.visible = !reducedMotion && !low;
    boulderMesh.count = low ? Math.ceil(fullBoulderCount * 0.45) : fullBoulderCount;
    juniperMesh.count = low ? Math.ceil(fullJuniperCount * 0.45) : fullJuniperCount;
    cottonMesh.count = low ? Math.ceil(fullCottonCount * 0.45) : fullCottonCount;
    trunkMesh.count = low ? Math.ceil(fullTrunkCount * 0.45) : fullTrunkCount;
    postMesh.visible = !low;
    skyMat.uniforms.cloudStrength.value = low ? 0.45 : 1.0;
  }

  update(0);

  return {
    update,
    applyQualityTier,
    dispose() {
      for (const geo of new Set(ownedGeometries)) geo.dispose();
      for (const mat of extras) mat.dispose();
      for (const tex of ownedTextures) tex.dispose();
    },
  };
}
