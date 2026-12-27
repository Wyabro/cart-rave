/**
 * redRockSundialTsl.js — Lazy TSL material builders for Red Rock Rim, Sundial Station,
 * and shared water-death FX WebGPU Ultra parity (M4 GFX-07).
 *
 * Imported ONLY by `src/webgpu/webgpuBackend.js` (0 KB on WebGL). Every builder returns a
 * Three.js NodeMaterial with a WebGL-compatible `.uniforms` proxy so existing per-frame
 * update loops remain unchanged.
 */

import * as THREE from "three";
import {
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  MeshPhysicalNodeMaterial,
  PointsNodeMaterial,
} from "three/webgpu";
import {
  cameraWorldMatrix, viewportSize, output, materialColor, materialMetalness, materialRoughness, mod,
  Fn,
  If,
  uniform,
  uv,
  attribute,
  texture,
  float,
  vec2,
  vec3,
  vec4,
  mat3,
  varying,
  positionLocal,
  positionView,
  positionWorld,
  normalLocal,
  normalWorld,
  normalView,
  positionViewDirection,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelWorldMatrix,
  modelWorldMatrixInverse,
  frontFacing,
  vertexColor,
  abs,
  asin,
  atan,
  clamp,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  exp2,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  normalize,
  pow,
  reflect,
  select,
  sign,
  sin,
  smoothstep,
  step,
} from "three/tsl";
import { SLICKROCK_AERIAL, SLICKROCK_SUN_DIR } from "../levels/slickrockPreview.js";

/**
 * Wraps a dictionary of TSL `uniform()` nodes in a WebGL-ShaderMaterial-compatible
 * `{ key: { get value(), set value() } }` proxy.
 * @param {Record<string, any>} nodes
 * @returns {Record<string, { value: any }>}
 */
function makeUniformProxy(nodes) {
  /** @type {Record<string, { value: any }>} */
  const proxy = {};
  for (const [k, node] of Object.entries(nodes)) {
    proxy[k] = {
      get value() {
        return node.value;
      },
      set value(v) {
        node.value = v;
      },
    };
  }
  return proxy;
}

/**
 * Copies standard PBR properties from a Three.js material onto a `NodeMaterial`.
 * @param {any} dst
 * @param {any} src
 */
function copyPbrProps(dst, src) {
  const keys = [
    "name", "color", "emissive", "emissiveIntensity", "roughness", "metalness",
    "map", "normalMap", "normalScale", "roughnessMap", "metalnessMap", "emissiveMap",
    "aoMap", "aoMapIntensity", "alphaMap", "envMap", "envMapIntensity",
    "clearcoat", "clearcoatRoughness", "ior", "reflectivity",
    "transparent", "opacity", "alphaTest", "side", "depthWrite", "depthTest",
    "blending", "fog", "toneMapped", "vertexColors", "wireframe", "flatShading",
    "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits",
  ];
  for (const k of keys) {
    if (src[k] === undefined) continue;
    if (src[k] && typeof src[k].clone === "function" && (src[k].isColor || src[k].isVector2)) {
      dst[k] = src[k].clone();
    } else {
      dst[k] = src[k];
    }
  }
  dst.userData = { ...(src.userData || {}) };
}

// ===========================================================================
// SHARED RED ROCK RIM HELPERS
// ===========================================================================

/**
 * TSL equivalent of `desertSkyGradient(vec3 ray)`.
 * @param {any} ray
 */
function desertSkyGradientTsl(ray) {
  const h = max(ray.y, float(0.0));
  const horizon = vec3(0.49, 0.60, 0.70);
  const midSky = vec3(0.15, 0.39, 0.66);
  const zenith = vec3(0.048, 0.17, 0.52);
  const dust = vec3(0.61, 0.47, 0.35);
  const skyA = mix(horizon, midSky, smoothstep(0.0, 0.22, h));
  const skyB = mix(skyA, zenith, smoothstep(0.18, 0.72, h));
  const dustAmt = exp(h.mul(-14.0)).mul(0.12).add(smoothstep(0.0, 0.42, ray.y.negate()).mul(0.50));
  return mix(skyB, dust, dustAmt);
}

/**
 * Computes canyon aerial-perspective transmittance + in-scattered haze color for PBR nodes.
 * @param {any} worldP
 */
function evalCanyonAerialTsl(worldP) {
  const delta = worldP.sub(cameraPosition);
  const dist = length(delta);
  const dust = float(1.0).sub(smoothstep(-135.0, -14.0, worldP.y));
  const d = max(float(0.0), dist.sub(SLICKROCK_AERIAL.near));
  const air = mix(float(1.0), float(SLICKROCK_AERIAL.dustBoost), dust);
  const da = d.mul(air);
  const qTerm = da.mul(SLICKROCK_AERIAL.quad);
  const scatter = float(1.0).sub(exp(da.mul(SLICKROCK_AERIAL.linear).add(qTerm.mul(qTerm)).negate()));
  const ray = normalize(delta.add(vec3(0.0, 0.001, 0.0)));
  const highHaze = mix(vec3(0.42, 0.55, 0.68), vec3(0.32, 0.46, 0.62), smoothstep(0.0, 0.55, ray.y));
  const gorgeHaze = vec3(0.61, 0.42, 0.29);
  const hazeColor = mix(highHaze, gorgeHaze, dust.mul(0.85));
  const farSkyAmt = smoothstep(460.0, 595.0, dist).mul(0.16);
  const farSkyCol = desertSkyGradientTsl(ray);
  const totalScatter = clamp(scatter.add(farSkyAmt.mul(float(1.0).sub(scatter))), 0.0, 1.0);
  const combinedHaze = mix(hazeColor, farSkyCol, farSkyAmt.div(max(totalScatter, float(1e-4))).clamp(0.0, 1.0));
  const valley = float(1.0).sub(smoothstep(-75.0, 25.0, worldP.y));
  const deepGorge = float(1.0).sub(smoothstep(-135.0, -90.0, worldP.y));
  const glint = pow(max(dot(ray, vec3(SLICKROCK_SUN_DIR)), float(1e-5)), 6.0);
  const layer = smoothstep(115.0, 385.0, dist).mul(glint.mul(0.09).add(0.22))
    .add(valley.mul(0.14).mul(smoothstep(75.0, 215.0, dist))).mul(0.42);
  const midVeil = mix(vec3(0.32, 0.46, 0.62), vec3(0.56, 0.54, 0.54), valley.mul(0.55).add(glint.mul(0.25)));
  const veil = mix(midVeil, vec3(0.64, 0.44, 0.31), deepGorge.mul(0.55));
  return { transmittance: float(1.0).sub(totalScatter).mul(float(1.0).sub(layer)),
    inScatter: mix(combinedHaze.mul(totalScatter), veil, layer) };
}

/**
 * Unpacks packed sandstone pigment to linear RGB.
 * @param {any} packedPigment
 */
function sandstoneColorTsl(packedPigment) {
  const pigment = packedPigment.mul(255.0).sub(160.0).mul(0.5);
  const srgb = clamp(
    vec3(230.0, 213.0, 196.0).add(vec3(0.64, 0.92, 1.06).mul(pigment)).div(255.0),
    0.0,
    1.0,
  );
  return pow(max(srgb.add(0.055).div(1.055), vec3(1e-5, 1e-5, 1e-5)), vec3(2.4, 2.4, 2.4));
}

// ===========================================================================
// RED ROCK RIM (src/levels/slickrockArt.js)
// ===========================================================================

/**
 * 1. Red Rock Rim wheel dust motes (`createCartDust`).
 * @returns {any}
 */
export function createSlickrockCartDustTsl() {
  const u = { elapsed: uniform(0.0) };

  const mat = new PointsNodeMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    sizeAttenuation: false,
  });

  const origin = attribute("puffOrigin", "vec3");
  const aBirth = attribute("birth", "float");
  const ageNode = u.elapsed.sub(aBirth).div(0.55);
  const eddyNode = fract(aBirth.mul(37.31));
  const liftNode = clamp(ageNode, 0.0, 1.0);

  mat.positionNode = Fn(() => {
    const dy = float(0.24).add(eddyNode.mul(0.46)).mul(liftNode);
    const dxz = vec2(float(0.65), eddyNode.sub(0.5)).mul(liftNode).mul(liftNode);
    return origin.add(vec3(dxz.x, dy, dxz.y));
  })();

  mat.sizeNode = select(
    ageNode.greaterThanEqual(1.0),
    float(1.0),
    clamp(
      float(1.36).add(liftNode.mul(3.8)).add(eddyNode.mul(0.55)).mul(float(480.0).div(max(float(1.0), positionView.z.negate()))),
      1.0,
      162.0,
    ),
  );

  const vAge = varying(ageNode);
  const vEddy = varying(eddyNode);

  const outNode = Fn(() => {
    const alive = step(float(0.0), vAge).mul(float(1.0).sub(step(float(1.0), vAge)));
    const pt = uv().flipY().mul(2.0).sub(1.0);
    const core = pt.mul(vec2(1.0, 1.35)).sub(vec2(0.0, 0.18));
    const wisp = pt.sub(vec2(vEddy.mul(0.74).sub(0.37), float(-0.28))).mul(1.72);
    const cloud = float(1.0).sub(smoothstep(0.0, 1.0, dot(core, core)));
    const veil = float(1.0).sub(smoothstep(0.0, 1.0, dot(wisp, wisp)));
    const breakup = sin(pt.x.mul(9.0).add(vEddy.mul(21.0)).add(vAge.mul(3.0))).mul(sin(pt.y.mul(8.0).sub(vAge.mul(4.0))));
    const fleck = sin(pt.x.mul(23.0).add(vEddy.mul(33.0)).add(vAge.mul(2.0))).mul(cos(pt.y.mul(18.0).add(vEddy.mul(13.0))));
    const alpha = cloud.mul(0.26).add(veil.mul(0.12)).mul(float(1.0).sub(vAge)).mul(float(0.80).add(breakup.mul(0.32)).add(fleck.mul(0.16))).mul(alive);
    const col = mix(vec3(0.46, 0.17, 0.055), vec3(0.87, 0.53, 0.22), veil);
    return vec4(col, clamp(alpha, 0.0, 1.0));
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 2. Red Rock Rim Moab daytime sky dome + towering updrafts + cumulus/cirrus + sun disc + distant mesas.
 * @param {THREE.Vector3} sunDirection
 * @returns {any}
 */
export function createSlickrockSkyTsl(sunDirection) {
  const u = {
    drift: uniform(0.0),
    cloudStrength: uniform(1.0),
    sunDir: uniform(sunDirection.clone()),
  };

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });

  const vRay = varying(positionLocal);
  mat.vertexNode = Fn(() => {
    const camRay = mat3(cameraViewMatrix).mul(positionLocal);
    const clip = cameraProjectionMatrix.mul(vec4(camRay, float(1.0)));
    return vec4(clip.x, clip.y, clip.w.mul(0.99999), clip.w);
  })();

  const hash2 = (/** @type {any} */ p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123));
  const noise2 = (/** @type {any} */ p) => {
    const i = floor(p);
    const f = fract(p);
    const w = f.mul(f).mul(vec2(3.0, 3.0).sub(f.mul(2.0)));
    return mix(
      mix(hash2(i), hash2(i.add(vec2(1.0, 0.0))), w.x),
      mix(hash2(i.add(vec2(0.0, 1.0))), hash2(i.add(vec2(1.0, 1.0))), w.x),
      w.y,
    );
  };
  const cloudFbm = (/** @type {any} */ p) => noise2(p).mul(0.50)
    .add(noise2(p.mul(2.13)).mul(0.27))
    .add(noise2(p.mul(4.37)).mul(0.15))
    .add(noise2(p.mul(8.71)).mul(0.08));

  const puff = (/** @type {any} */ p, /** @type {[number, number]} */ c, /** @type {[number, number]} */ r) => {
    const v = p.sub(vec2(c[0], c[1])).div(vec2(r[0], r[1]));
    return exp2(dot(v, v).negate());
  };

  const addTower = (
    /** @type {any} */ sky,
    /** @type {any} */ ray,
    /** @type {[number, number]} */ axisArr,
    /** @type {number} */ height,
    /** @type {number} */ lean,
    /** @type {any} */ pixel,
  ) => {
    const axis = vec2(axisArr[0], axisArr[1]);
    const across = vec2(-axisArr[1], axisArr[0]);
    const align = dot(ray.xz, axis);
    const out = sky.toVar();
    If(align.greaterThanEqual(0.72).and(ray.y.greaterThan(0.0)).and(ray.y.lessThanEqual(0.60)), () => {
      const py = ray.y.div(height);
      const px = dot(ray.xz, across).add(sin(u.drift).mul(0.028)).sub(py.sub(0.15).mul(lean));
      const p = vec2(px, py);
      const cuv = p.mul(12.0).add(axis.mul(17.0)).add(vec2(u.drift.mul(0.23), float(0.0)));
      const grain = noise2(cuv.mul(3.0)).sub(0.5).mul(float(1.0).sub(smoothstep(0.28, 0.50, pixel.mul(36.0 / height))));
      const fine = noise2(cuv.mul(6.5)).sub(0.5).mul(float(1.0).sub(smoothstep(0.28, 0.50, pixel.mul(78.0 / height))));
      const vapor = noise2(cuv).sub(0.5);
      const folds = noise2(cuv.mul(2.1)).sub(0.5);
      const q = p.add(vec2(vapor, folds).mul(0.048));
      const mass = puff(q, [0.0, 0.105], [0.29, 0.052])
        .add(puff(q, [-0.085, 0.18], [0.090, 0.079]))
        .add(puff(q, [0.012, 0.265], [0.088, 0.105]))
        .add(puff(q, [0.155, 0.155], [0.069, 0.074]));
      const density = mass.add(vapor.mul(0.40)).add(folds.mul(0.26)).add(grain.mul(0.28)).add(fine.mul(0.15));
      const alpha = smoothstep(0.44, 0.80, density).mul(smoothstep(0.035, 0.12, ray.y));
      const lit = smoothstep(
        0.085,
        0.36,
        q.y.add(vapor.mul(0.14)).add(folds.mul(0.10)).add(grain.mul(0.075)).add(fine.mul(0.045))
          .add(q.x.mul(dot(across, u.sunDir.xz)).mul(0.26)),
      );
      const light = mix(vec3(0.35, 0.40, 0.50), vec3(1.18, 1.15, 1.10), lit);
      out.assign(mix(sky, light, alpha.mul(0.91).mul(smoothstep(0.72, 0.84, align))));
    });
    return out;
  };

  mat.colorNode = Fn(() => {
    const d = normalize(vRay);
    const h = max(d.y, float(0.0));
    const skyCol = desertSkyGradientTsl(d).toVar();
    const pixel = max(length(dFdx(d)), length(dFdy(d)));

    skyCol.assign(addTower(skyCol, d, [-0.96, 0.28], 0.89, 0.29, pixel));
    skyCol.assign(addTower(skyCol, d, [-0.80, -0.60], 0.55, -0.36, pixel));
    skyCol.assign(addTower(skyCol, d, [0.80, 0.60], 1.12, -0.20, pixel));
    skyCol.assign(addTower(skyCol, d, [0.28, -0.96], 0.72, 0.12, pixel));

    If(u.cloudStrength.greaterThan(0.01).and(d.y.greaterThan(0.01)), () => {
      const cuv = d.xz.div(h.add(0.14)).mul(1.42).add(vec2(u.drift, u.drift.mul(0.24)));
      const cirrusUv = vec2(cuv.x.mul(0.8).add(cuv.y.mul(0.37)), cuv.y.mul(5.4)).add(vec2(2.7, -4.8));
      const cirrus = smoothstep(0.60, 0.84, cloudFbm(cirrusUv));
      skyCol.assign(mix(skyCol, vec3(0.66, 0.70, 0.73), cirrus.mul(smoothstep(0.10, 0.38, h)).mul(0.28).mul(u.cloudStrength)));
      const vapor = cloudFbm(cuv);
      const detail = cloudFbm(cuv.mul(2.4).add(vec2(4.2, -1.9)));
      const density = smoothstep(0.52, 0.72, vapor.mul(0.84).add(detail.mul(0.16)));
      const horizonFade = smoothstep(0.02, 0.18, h);
      const cloudCol = mix(vec3(0.36, 0.42, 0.50), vec3(0.68, 0.66, 0.63), smoothstep(0.53, 0.74, vapor));
      skyCol.assign(mix(skyCol, cloudCol, density.mul(horizonFade).mul(0.85).mul(u.cloudStrength)));
    });

    const sunDot = max(dot(d, u.sunDir), float(0.0));
    const sunDotSafe = max(sunDot, float(1e-5));
    const mie = pow(sunDotSafe, float(9.0)).mul(0.05)
      .add(pow(sunDotSafe, float(90.0)).mul(0.14))
      .add(pow(sunDotSafe, float(380.0)).mul(0.10));
    skyCol.addAssign(vec3(0.80, 0.62, 0.40).mul(mie));
    skyCol.addAssign(vec3(1.35, 0.98, 0.55).mul(smoothstep(0.9999893, 0.9999954, sunDot)));

    // * Three staggered sun-bleached mesas beyond the far plane.
    If(abs(d.z).greaterThan(0.44).and(d.y.lessThan(0.14)), () => {
      const bearing = d.x.div(max(abs(d.z), float(1e-4))).add(sign(d.z).mul(4.0));
      const mask = smoothstep(0.44, 0.63, abs(d.z));
      for (let i = 0; i < 3; i += 1) {
        const tier = float(i);
        const mx = bearing.mul(6.0 + i * 2.2).add(i * 37.0);
        const beds = noise2(vec2(mx, float(1.0)));
        const ridge = smoothstep(0.38, 0.58, beds).mul(0.048)
          .add(beds.mul(0.026))
          .add(noise2(vec2(mx.mul(5.0), float(4.0))).mul(0.009));
        const mh = d.y.add(cameraPosition.y.div(1700.0 - 510.0 * i)).add(0.048 + i * 0.067).sub(ridge);
        const tintBase = mix(vec3(0.51, 0.39, 0.34), vec3(0.43, 0.22, 0.115), tier.mul(0.5));
        const tintLit = tintBase.add(smoothstep(-0.04, 0.0, mh).mul(0.055)).add(sin(mh.mul(320.0).add(beds)).mul(0.025));
        const tint = mix(tintLit, skyCol, float(0.53 - i * 0.17));
        skyCol.assign(mix(skyCol, tint, mask.mul(float(1.0).sub(smoothstep(-0.002, 0.002, mh)))));
      }
    });

    return skyCol;
  })();

  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 3. Red Rock Rim triplanar sandstone / cliff / cap / basin / road material (`weather()`).
 * @param {THREE.MeshStandardMaterial} srcMat
 * @param {{
 *   heat?: THREE.Vector2,
 *   microMap: THREE.Texture,
 *   macroMap: THREE.Texture,
 *   sunDirection: THREE.Vector3,
 *   detailedDeck?: boolean,
 *   isCap?: boolean,
 *   isBasin?: boolean,
 *   isTower?: boolean,
 *   isRoad?: boolean,
 *   hasTalus?: boolean,
 *   hasMineralWash?: boolean,
 *   normalScale?: number,
 * }} opts
 * @returns {any}
 */
export function createSlickrockRockTsl(srcMat, opts) {
  const mat = new MeshStandardNodeMaterial();
  copyPbrProps(mat, srcMat);
  mat.fog = false;

  const isCap = opts.isCap === true;
  const isBasin = opts.isBasin === true;
  const isTower = opts.isTower === true;
  const isRoad = opts.isRoad === true;
  const hasTalus = isTower || opts.hasTalus === true;
  const hasMineralWash = opts.hasMineralWash === true;
  const canyonWall = !isCap && !isBasin && !isRoad;
  const rockNormalScale = float(opts.normalScale ?? 1.15);
  const uCliffSun = uniform(opts.sunDirection.clone());
  const baseColor = uniform(srcMat.color.clone()).rgb;
  const baseRoughness = float(srcMat.roughness);
  const useVCol = srcMat.vertexColors === true;
  // * GFX-07-QA (RR-01): NodeMaterial.setupDiffuseColor automatically multiplies colorNode by
  // * vertexColor() when `mat.vertexColors === true`. Disable automatic multiply so colorNode
  // * applies vertexColor() once to rock albedo without squaring it or tinting alluvial sand.
  mat.vertexColors = false;

  if (isRoad) {
    mat.colorNode = Fn(() => {
      const roadSample = texture(opts.macroMap, uv().mul(vec2(3.0, 1.0)));
      const { transmittance } = evalCanyonAerialTsl(positionWorld);
      const base = useVCol ? baseColor.mul(vertexColor().rgb) : baseColor;
      return base.mul(float(1.0).add(roadSample.a.sub(0.63).mul(0.80))).mul(transmittance);
    })();
    mat.emissiveNode = Fn(() => evalCanyonAerialTsl(positionWorld).inScatter)();
    mat.roughnessNode = Fn(() => {
      const roadSample = texture(opts.macroMap, uv().mul(vec2(3.0, 1.0)));
      return clamp(baseRoughness.mul(float(0.90).add(roadSample.a.mul(0.20))), 0.5, 0.99);
    })();
    return mat;
  }

  const heat = uniform(opts.heat ?? new THREE.Vector2());
  if (canyonWall) {
    mat.positionNode = Fn(() => {
      const world = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      const view = cameraViewMatrix.mul(world);
      const clip = cameraProjectionMatrix.mul(view);
      const rock = world.xyz;
      const wave = sin(dot(rock, vec3(0.16, 0.23, 0.11)).add(heat.x.mul(2.2)))
        .add(sin(dot(rock, vec3(-0.21, 0.31, 0.17)).sub(heat.x.mul(2.7))).mul(0.30));
      const offset = heat.y.mul(smoothstep(95.0, 200.0, view.z.negate())).mul(clip.w).mul(0.0030).mul(wave);
      // Shift along world-space camera-up so clip.y shifts by `offset` (exact WebGL gl_Position.y parity).
      const camUp = modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0))).xyz;
      return positionLocal.add(camUp.mul(offset.div(cameraProjectionMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).y)));
    })();
  }

  const capLipAttr = isTower ? varying(attribute("towerLip", "float")) : null;

  /** Evaluates shared rock geometry & samples for color/roughness/normal nodes. */
  const evalRock = () => {
    const p = positionWorld;
    const rawN = normalize(normalWorld);
    const orientedN = srcMat.side === THREE.DoubleSide
      ? select(frontFacing, rawN, rawN.negate())
      : rawN;

    const camDist = length(p.sub(cameraPosition));
    const microFade = float(1.0).sub(smoothstep(6.0, 70.0, camDist));
    const capBlend = isCap ? float(1.0) : isTower ? capLipAttr : float(0.0);

    let wn = orientedN;
    if (canyonWall) {
      // * WGSL screen-Y dFdy is inverted vs GLSL; orient plane normal outward toward wn (RR-01).
      const planeRaw = normalize(cross(dFdx(p), dFdy(p)).add(vec3(0.0, 1e-6, 0.0)));
      const plane = select(dot(wn, planeRaw).lessThan(0.0), planeRaw.negate(), planeRaw);
      const planar = smoothstep(0.36, 0.92, dot(wn, plane));
      wn = normalize(mix(wn, plane, planar.mul(0.36).mul(float(1.0).sub(capBlend))));
    }

    let sandCover = /** @type {any} */ (float(0.0));
    let talusRelief = /** @type {any} */ (float(0.0));
    if (!isCap && !isBasin) {
      const sandHeight = sin(p.x.mul(0.16)).mul(cos(p.z.mul(0.13))).mul(3.5);
      sandCover = float(1.0).sub(smoothstep(-135.0, -116.0, p.y.add(sandHeight)));
      let sandProjection;
      if (hasTalus) {
        talusRelief = smoothstep(-141.0, -132.0, p.y).mul(float(1.0).sub(smoothstep(-122.0, -108.0, p.y)));
        sandProjection = mix(float(0.96), float(0.28), talusRelief).mul(sandCover);
      } else {
        sandProjection = sandCover.mul(0.82);
      }
      wn = normalize(mix(wn, vec3(0.0, 1.0, 0.0), sandProjection));
    }

    const triW0 = pow(max(abs(wn), vec3(1e-5, 1e-5, 1e-5)), vec3(4.5, 4.5, 4.5));
    const triW = triW0.div(max(triW0.x.add(triW0.y).add(triW0.z), float(1e-5)));

    let strataTilt = p.x.mul(0.019).add(p.z.mul(0.012)).add(sin(p.x.mul(0.038)).mul(cos(p.z.mul(0.038))).mul(0.13));
    if (canyonWall) strataTilt = strataTilt.mul(mix(float(0.22), float(1.0), capBlend));
    const layer = p.y.mul(0.155).add(strataTilt);

    const baseX = vec2(p.z.mul(0.048), layer);
    const baseZ = vec2(p.x.mul(0.048), layer);
    const triUvY = vec2(
      p.x.mul(0.038).add(p.z.mul(0.009)),
      p.z.mul(0.038).add(p.y.mul(0.021)).add(sin(p.x.mul(0.07)).mul(0.07)),
    );
    let heatWarp;
    if (canyonWall) {
      // Rising desert convection mirage gated strictly beyond 95 m so foreground stays locked.
      const heatMask = heat.y.mul(smoothstep(95.0, 185.0, camDist)).mul(float(1.0).sub(smoothstep(-20.0, 40.0, p.y)));
      const heatConv = sin(p.x.mul(0.14).add(heat.x.mul(2.1))).mul(cos(p.y.mul(0.22).sub(heat.x.mul(3.2))))
        .add(sin(p.z.mul(0.19).sub(p.y.mul(0.31)).add(heat.x.mul(2.8))).mul(0.45));
      heatWarp = vec2(heatConv.mul(0.018), heatConv.mul(0.032)).mul(heatMask);
    }
    const triUvX = heatWarp ? baseX.add(heatWarp) : baseX;
    const triUvZ = heatWarp ? baseZ.add(heatWarp) : baseZ;

    const sampleX = texture(opts.macroMap, triUvX);
    const sampleY = texture(opts.macroMap, triUvY);
    const sampleZ = texture(opts.macroMap, triUvZ);
    const microSample = texture(opts.microMap, vec2(p.x.add(p.y.mul(0.35)), p.z.sub(p.y.mul(0.25))).mul(0.56));

    const steep = float(1.0).sub(smoothstep(0.20, 0.66, abs(wn.y)));
    const chuteA = sin(p.x.mul(0.27).add(p.z.mul(0.23)).add(sin(p.x.mul(0.062).sub(p.z.mul(0.052))).mul(2.3)));
    const chuteB = cos(p.x.mul(0.61).sub(p.z.mul(0.54)).add(cos(p.z.mul(0.11)).mul(1.5)));
    const streakDetail = float(0.5).add(float(0.5).mul(sin(p.x.mul(1.35).sub(p.z.mul(1.12)).add(sin(p.y.mul(0.085)).mul(0.75)))));
    const rainRunoff = smoothstep(-28.0, 2.5, p.y).mul(0.35).add(0.65);

    const bedding = layer.add(float(1.0).sub(capBlend).mul(
      sin(p.y.mul(0.112).add(p.x.mul(0.027))).mul(0.25).add(cos(p.y.mul(0.071).sub(p.z.mul(0.035))).mul(0.18)),
    ));
    const bandA = float(0.5).add(float(0.5).mul(sin(bedding.mul(6.28318 * 1.35))));
    let varnish = smoothstep(0.36, 0.92, chuteA.mul(0.68).add(chuteB.mul(0.32))).mul(streakDetail).mul(steep).mul(rainRunoff);
    if (canyonWall) varnish = varnish.mul(mix(float(0.12), float(0.46), bandA));

    let fault = /** @type {any} */ (float(0.0));
    let outcrop = /** @type {any} */ (float(0.0));
    let bedY = /** @type {any} */ (p.y);
    let shelf = /** @type {any} */ (float(0.0));
    let shale = /** @type {any} */ (float(0.0));
    if (canyonWall) {
      fault = dot(vec3(sampleX.a, sampleY.a, sampleZ.a), triW).sub(0.63);
      const outcropUv = vec2(p.x.mul(0.013).add(p.z.mul(0.017)), p.y.mul(0.018).add(p.x.mul(0.004)));
      outcrop = texture(opts.macroMap, outcropUv).a.sub(0.63);
      bedY = p.y.add(strataTilt.mul(2.4)).add(fault.mul(3.2)).add(outcrop.mul(7.0));
      const bed = fract(bedY.add(5.0).add(sin(bedY.mul(0.16)).mul(1.6)).div(23.0));
      shelf = smoothstep(0.49, 0.54, bed).mul(float(1.0).sub(smoothstep(0.57, 0.76, bed)));
      shale = smoothstep(0.23, 0.39, bed).mul(float(1.0).sub(smoothstep(0.45, 0.53, bed)));
    }

    let relief = /** @type {any} */ (float(0.0));
    let sunEdge = /** @type {any} */ (float(0.0));
    let undercut = /** @type {any} */ (float(0.0));
    let split = /** @type {any} */ (float(0.0));
    let wallMask = /** @type {any} */ (float(0.0));
    if (hasTalus) {
      wallMask = steep.mul(float(1.0).sub(capBlend)).mul(smoothstep(-125.0, -95.0, p.y));
      const contact = bedY.add(outcrop.mul(1.5)).add(fault.mul(0.65));
      const ledgePhase = contact.mul(0.13).add(sin(contact.mul(0.47)).mul(0.19));
      const lip = fract(ledgePhase.add(0.34)).sub(0.5);
      const aa = min(float(0.16), fwidth(ledgePhase).mul(0.52));
      undercut = float(1.0).sub(smoothstep(float(0.014), float(0.085).add(aa), abs(lip.add(0.04))));
      sunEdge = smoothstep(float(-0.025).sub(aa), float(0.035).add(aa), lip).mul(float(1.0).sub(smoothstep(0.065, 0.24, lip)));
      const exposure = smoothstep(-0.16, 0.12, outcrop.add(fault.mul(0.65)));
      relief = wallMask.mul(float(0.33).add(exposure.mul(0.67))).mul(float(1.0).sub(smoothstep(0.05, 0.16, aa)));

      const jointUv0 = vec2(p.x.add(p.z.mul(0.43)), p.z.sub(p.x.mul(0.43))).mul(vec2(0.082, 0.064));
      const jointUv = /** @type {any} */ (jointUv0
        .add(sin(jointUv0.mul(2.4).add(jointUv0.yx)).mul(0.17))
        .add(vec2(0.17, -0.13).mul(outcrop.add(fault.mul(0.32)).add(p.y.mul(0.042)))));
      const gap = /** @type {any} */ (abs(fract(jointUv.add(0.5)).sub(0.5)));
      const widthPx = /** @type {any} */ (min(fwidth(jointUv), vec2(0.15, 0.15)));
      const fissureX = float(1.0).sub(smoothstep(float(0.004), float(0.035).add(widthPx.x), gap.x))
        .mul(float(1.0).sub(smoothstep(0.027, 0.12, widthPx.x)));
      const fissureY = float(1.0).sub(smoothstep(float(0.004), float(0.035).add(widthPx.y), gap.y))
        .mul(float(1.0).sub(smoothstep(0.027, 0.12, widthPx.y)));
      split = max(fissureX, fissureY).mul(wallMask).mul(float(0.25).add(shale.mul(0.75)))
        .mul(float(1.0).sub(shelf.mul(0.85))).mul(float(0.28).add(exposure.mul(0.72)));
    }

    let capTirePolish = /** @type {any} */ (float(0.0));
    let flank = /** @type {any} */ (float(0.0));
    let capR = /** @type {any} */ (float(0.0));
    if (isCap || isTower) {
      const ellipR = length(vec2(p.x.div(33.0), p.z.div(29.0)));
      const capAngle = atan(p.z.div(29.0), p.x.div(33.0));
      const capWidth = float(1.0).add(cos(capAngle.mul(4.0).add(0.35)).mul(0.035)).add(sin(capAngle.mul(3.0)).mul(0.024));
      capR = ellipR.div(capWidth);
      flank = smoothstep(0.997, 0.905, wn.y).mul(capBlend);
      const dRing = abs(capR.sub(0.58)).mul(5.2);
      const driftRing = exp(dRing.mul(dRing).negate());
      const aLane = min(abs(p.x), abs(p.z)).mul(0.20);
      const approachLane = exp(aLane.mul(aLane).negate()).mul(float(1.0).sub(smoothstep(7.0, 27.0, length(p.xz))));
      const cLane = capR.sub(0.865).mul(11.0);
      const crestLane = exp(cLane.mul(cLane).negate());
      capTirePolish = clamp(driftRing.mul(0.66).add(approachLane.mul(0.52)).add(crestLane.mul(0.46)), 0.0, 1.0).mul(capBlend);
    }

    return {
      p, wn, camDist, microFade, capBlend, sandCover, talusRelief, triW, layer,
      sampleX, sampleY, sampleZ, microSample, steep, chuteA, chuteB, bandA, varnish,
      bedY, fault, outcrop, shelf, shale, relief, sunEdge, undercut, split, wallMask, capTirePolish, flank, capR,
    };
  };

  let rockCache = null;
  const getRock = () => (rockCache ??= evalRock());

  mat.colorNode = Fn(() => {
    const r = getRock();
    const {
      p, wn, microFade, capBlend, sandCover, triW, layer,
      sampleX, sampleY, sampleZ, microSample, steep, chuteA, chuteB, bandA, varnish,
      bedY, fault, outcrop, shelf, shale, relief, sunEdge, undercut, split, wallMask, capTirePolish, flank, capR,
    } = r;

    const colX = sandstoneColorTsl(sampleX.a);
    const colY = sandstoneColorTsl(mix(sampleY.a, float(0.64), capBlend.mul(0.58)));
    const colZ = sandstoneColorTsl(sampleZ.a);
    const triAlbedo = colX.mul(triW.x).add(colY.mul(triW.y)).add(colZ.mul(triW.z));
    const microGrain = mix(float(1.0), float(0.88).add(microSample.a.mul(0.24)), microFade);

    const bandB = pow(max(float(0.5).add(float(0.5).mul(cos(layer.mul(6.28318 * 0.52).add(1.05)))), float(1e-5)), float(5.0));
    const thinLamina = pow(max(float(0.5).add(float(0.5).mul(sin(layer.mul(6.28318 * 3.8).add(0.4)))), float(1e-5)), float(8.0));
    let strataTint = mix(mix(vec3(0.94, 0.84, 0.77), vec3(0.88, 0.74, 0.66), capBlend), vec3(1.06, 0.99, 0.92), bandA);
    strataTint = mix(strataTint, vec3(0.76, 0.53, 0.45), bandB.mul(mix(float(0.39), float(0.56), capBlend)));
    strataTint = mix(strataTint, vec3(1.11, 1.05, 0.97), thinLamina.mul(0.18));

    const varnishTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.36, 0.31, 0.35), varnish.mul(0.76));
    const crestRim = smoothstep(0.35, 0.78, wn.y).mul(float(1.0).sub(smoothstep(0.78, 0.98, wn.y)));
    const mineralRimTint = mix(vec3(1.0, 1.0, 1.0), vec3(1.12, 1.07, 0.99), crestRim.mul(0.34));
    const overhangShade = mix(mix(float(0.72), float(0.60), capBlend), float(1.0), smoothstep(-0.42, 0.24, wn.y));

    const faceStrata = pow(
      max(float(0.5).add(float(0.5).mul(sin(layer.mul(6.28318 * 2.1).add(sin(p.x.mul(0.09).add(p.z.mul(0.07))).mul(0.6))))), float(1e-5)),
      float(3.0),
    );
    const faceTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.84, 0.78, 0.74), faceStrata.mul(steep).mul(float(1.0).sub(capBlend)).mul(0.55));
    let geo = triAlbedo.mul(microGrain).mul(strataTint).mul(varnishTint).mul(mineralRimTint).mul(overhangShade).mul(faceTint);

    if (canyonWall) {
      let mineral = vec3(1.0, 1.0, 1.0).add(vec3(0.21, 0.28, 0.32).mul(shelf)).sub(vec3(0.14, 0.20, 0.23).mul(shale));
      mineral = mix(vec3(1.0, 1.0, 1.0), mineral, smoothstep(-0.12, 0.09, outcrop.add(0.05)));
      mineral = mineral.mul(clamp(float(1.0).add(outcrop.mul(1.65)), 0.64, 1.28));
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), mineral, float(1.0).sub(capBlend).mul(smoothstep(-133.0, -100.0, p.y))));
      const sunward = smoothstep(-0.12, 0.63, dot(wn, uCliffSun));
      const buff = smoothstep(-0.14, 0.14, outcrop.add(shelf.mul(0.12)).sub(shale.mul(0.09)));
      const cliffTone = mix(vec3(0.87, 0.95, 1.08), vec3(1.08, 1.29, 1.34), sunward)
        .mul(vec3(1.0, 1.0, 1.0).add(vec3(0.13, 0.25, 0.31).mul(buff).mul(sunward)));
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), cliffTone, float(1.0).sub(capBlend).mul(float(1.0).sub(sandCover))));
    }

    if (hasTalus) {
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(1.32, 1.44, 1.54), shelf.mul(wallMask)));
      geo = geo.mul(float(1.0).add(relief.mul(sunEdge.mul(0.48).sub(undercut.mul(0.47)))).sub(split.mul(0.39)));
    }

    if (hasMineralWash) {
      const washChannels = smoothstep(0.33, 0.89, chuteB.mul(0.65).sub(chuteA.mul(0.35)));
      const washBed = fract(layer.mul(1.64).add(sin(p.x.mul(0.07).add(p.z.mul(0.09))).mul(0.16)));
      const washFalloff = smoothstep(0.04, 0.22, washBed).mul(float(1.0).sub(smoothstep(0.27, 0.9, washBed)));
      const wash = washChannels.mul(washFalloff).mul(steep).mul(float(1.0).sub(varnish));
      const exposedBed = faceStrata.mul(crestRim).mul(float(0.35).add(washChannels.mul(0.65)));
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(1.29, 1.31, 1.26), wash.mul(0.72).add(exposedBed.mul(0.45))));
    }

    if (isCap || isTower) {
      const lipMineral = smoothstep(0.94, 0.972, capR);
      const rimApron = smoothstep(0.72, 0.86, capR).mul(float(1.0).sub(lipMineral));
      const rimBand = smoothstep(0.83, 0.875, capR).mul(float(1.0).sub(lipMineral));
      const shoulderCrest = smoothstep(1.35, 3.05, p.y);
      const scourChannel = sin(p.x.mul(0.31).add(sin(p.z.mul(0.19)).mul(1.7))).mul(cos(p.z.mul(0.27).sub(cos(p.x.mul(0.14)).mul(0.9))));
      const benchStep = sin(p.z.mul(0.44).sub(sin(p.x.mul(0.21)).mul(0.8))).mul(cos(p.x.mul(0.38).add(sin(p.z.mul(0.33)).mul(0.6))));
      const gravelLag = sin(p.x.mul(0.92).sub(p.z.mul(0.74)).add(sin(p.z.mul(0.25)).mul(2.1))).mul(cos(p.z.mul(0.86).add(p.x.mul(0.23))));
      const capMottle = scourChannel.add(benchStep.mul(0.52)).add(gravelLag.mul(0.34));
      let capRock = triAlbedo.mul(microGrain).mul(float(1.0).add(capMottle.mul(0.16)));
      const grit = smoothstep(0.64, 0.81, sampleY.b.add(gravelLag.mul(0.16))).mul(rimApron);
      capRock = capRock.mul(mix(vec3(1.0, 1.0, 1.0), vec3(0.86, 0.76, 0.69), grit));
      geo = mix(geo, capRock, smoothstep(0.42, 0.82, wn.y).mul(0.94).mul(capBlend));

      const flankRock = capRock.mul(float(1.0).add(sin(p.x.mul(0.34).add(p.z.mul(0.29)).add(layer.mul(2.0))).mul(0.14)));
      geo = mix(geo, flankRock.mul(vec3(0.95, 0.91, 0.87)), flank.mul(0.58));

      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(1.11, 1.06, 0.98), shoulderCrest.mul(0.16).mul(capBlend)));
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(0.78, 0.66, 0.58), rimApron.mul(0.5).mul(capBlend)));
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(0.66, 0.50, 0.42), rimBand.mul(capBlend)));
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(1.28, 1.22, 1.10), lipMineral.mul(capBlend)));
      const capDome = float(1.0).sub(smoothstep(0.20, 0.42, capR)).mul(capBlend);
      geo = mix(geo, geo.mul(vec3(1.14, 1.09, 1.01)), capDome);
      geo = geo.mul(mix(vec3(1.0, 1.0, 1.0), vec3(0.91, 0.88, 0.86), clamp(capTirePolish.mul(2.35), 0.0, 1.0)));
    }

    if (isBasin) {
      geo = mix(geo, colY.mul(microGrain).mul(vec3(0.98, 0.95, 0.92)), 0.52).mul(vec3(1.01, 1.16, 1.24));
    }

    const base = useVCol ? baseColor.mul(vertexColor().rgb) : baseColor;
    let albedo = base.mul(geo);
    if (!isCap && !isBasin) {
      const sandShade = float(0.96).add(sin(p.x.mul(0.04).add(p.z.mul(0.075))).mul(0.08));
      const sandPigment = vec3(0.552 * 1.01, 0.250 * 1.16, 0.122 * 1.24).mul(sandShade);
      const sandGrain = colY.mul(microGrain).mul(vec3(0.98, 0.95, 0.92));
      albedo = mix(albedo, sandPigment.mul(mix(geo, sandGrain, 0.52)), sandCover);
    }

    const dist = r.camDist;
    if (isCap) {
      const grain = texture(opts.microMap,p.xz.mul(.39).add(p.y.mul(.12))).r.sub(.5);
      const h = p.y.mul(.88).add(dot(p.xz,vec2(.19,.077)))
        .add(sin(p.z.mul(.54).add(p.x.mul(.35))).mul(.24))
        .add(sin(p.x.mul(1.7)).mul(.08)).add(grain.mul(.08))
        .add(sin(p.x.mul(.77).add(p.z.mul(.9))).mul(.11))
        .add(sin(p.z.mul(2.2).sub(p.x.mul(1.33))).mul(.043));
      const patch = sin(p.x.mul(.51).add(sin(p.z.mul(.6)).mul(1.7)).add(p.z.mul(.27))).mul(.5).add(.5);
      const fade = float(1).sub(smoothstep(.04,.36,fwidth(h)));
      const edge = float(1).sub(smoothstep(.01,.055,abs(fract(h).sub(.5)))).mul(fade);
      const bed = sin(h.mul(6.283)).add(sin(h.mul(18.85)).mul(.4));
      const tint = vec3(.96,.89,.81).add(vec3(.065,.097,.11).mul(bed).mul(fade))
        .add(vec3(.24,.34,.4).mul(edge).mul(patch))
        .add(grain.mul(.58).mul(float(1).sub(smoothstep(5,24,dist))));
      albedo = albedo.mul(mix(tint,vec3(1),smoothstep(38,140,dist)));
    }
    if (canyonWall) {
      const trace = dot(p.xz,vec2(.84,.57)).add(p.y.mul(.06)).add(fault.mul(.32));
      const face = vec2(trace,bedY);
      const rough = texture(opts.microMap,face.mul(.053)).r.sub(.5);
      const streak = texture(opts.macroMap,face.mul(vec2(.027,.002))).r;
      const warp = texture(opts.microMap,face.mul(vec2(.013,.002))).r;
      const wash = smoothstep(.26,.79,streak.mul(.48).add(warp.mul(.52)).add(rough.mul(.15)));
      const h = bedY.add(outcrop.mul(.8)).add(rough.mul(.36));
      const phase = h.mul(.203).add(sin(h.mul(.73)).mul(.13));
      const seam = fract(phase).sub(.5);
      const cutoff = float(1).sub(smoothstep(.12,.38,fwidth(phase)));
      const shade = exp(abs(seam.add(.055)).mul(-17)).mul(cutoff);
      const light = exp(abs(seam.sub(.04)).mul(-12)).mul(cutoff);
      const joints = abs(sin(trace.mul(.32).add(warp.mul(2.1)).add(streak.mul(.5)).add(rough.mul(.14))));
      const fissure = float(1).sub(smoothstep(.02,fwidth(trace).add(.13),joints))
        .mul(float(1).sub(smoothstep(.25,1,fwidth(trace))));
      const oxide = mix(vec3(1.19,1.04,.93),vec3(.55,.44,.51),wash.mul(shale.mul(.45).add(.48)))
        .mul(light.mul(.38).add(1).sub(shade.mul(.41)).sub(fissure.mul(.24)).add(rough.mul(.48)))
        .add(vec3(.12,.18,.21).mul(shelf));
      albedo = albedo.mul(mix(vec3(1),oxide,float(1).sub(capBlend).mul(float(1).sub(sandCover))));
    }
    const { transmittance } = evalCanyonAerialTsl(p);
    return albedo.mul(transmittance);
  })();

  mat.emissiveNode = Fn(() => {
    const { inScatter, transmittance } = evalCanyonAerialTsl(positionWorld);
    if (!canyonWall) return inScatter;
    const wn = normalize(normalWorld);
    const capBlend = isTower ? capLipAttr : float(0.0);
    const skyFill = float(1.0).sub(capBlend).mul(float(1.0).sub(smoothstep(-0.18, 0.48, dot(wn, uCliffSun))));
    const coolBounce = vec3(0.012, 0.021, 0.042).mul(skyFill).mul(transmittance);
    return inScatter.add(coolBounce);
  })();

  mat.roughnessNode = Fn(() => {
    const r = getRock();
    const triRough = dot(vec3(r.sampleX.b, r.sampleY.b, r.sampleZ.b), r.triW);
    const microRough = mix(float(1.0), float(0.78).add(r.microSample.b.mul(0.36)), r.microFade.mul(0.75));
    const grainRough = mix(float(0.98), triRough.mul(microRough), opts.detailedDeck ? 0.72 : 0.42);
    const minRough = canyonWall
      ? mix(float(0.76), float(0.82), smoothstep(160.0, 260.0, r.camDist))
      : float(opts.detailedDeck ? 0.61 : 0.76);
    return clamp(
      baseRoughness.mul(grainRough).sub(r.varnish.mul(0.065)).sub(r.capTirePolish.mul(opts.detailedDeck ? 0.21 : 0.055)).add(r.flank.mul(0.04)),
      minRough,
      0.99,
    );
  })();

  mat.normalNode = Fn(() => {
    const r = getRock();
    const microN = r.microSample.xy.mul(2.0).sub(1.0).mul(r.microFade.mul(0.52).mul(float(1.0).sub(r.capBlend.mul(0.62))));
    const nX = r.sampleX.xy.mul(2.0).sub(1.0).add(microN.mul(0.45));
    const nY = r.sampleY.xy.mul(2.0).sub(1.0).mul(mix(float(1.0), float(0.72), r.capBlend)).add(microN);
    const nZ = r.sampleZ.xy.mul(2.0).sub(1.0).add(microN.mul(0.45));
    const nScale = isTower ? mix(rockNormalScale, float(1.0), r.capBlend) : rockNormalScale;
    let wp = vec3(
      nY.x.mul(r.triW.y).add(nZ.x.mul(r.triW.z)),
      nX.y.mul(r.triW.x).add(nZ.y.mul(r.triW.z)),
      nX.x.mul(r.triW.x).add(nY.y.mul(r.triW.y)),
    ).mul(nScale);
    if (hasTalus) {
      wp = vec3(wp.x, wp.y.add(r.relief.mul(r.sunEdge.mul(0.48).sub(r.undercut.mul(0.24)))), wp.z)
        .mul(float(1.0).sub(r.talusRelief.mul(0.82)));
    }
    const perp = wp.sub(r.wn.mul(dot(r.wn, wp)));
    const triWorldN = normalize(r.wn.add(perp));
    return normalize(mat3(cameraViewMatrix).mul(triWorldN));
  })();

  return mat;
}

/**
 * 4. Red Rock Rim distant La Sal alpine mountains (`alpineMat`, unlit MeshBasicNodeMaterial).
 * @param {THREE.MeshBasicMaterial} srcMat
 * @param {{ alpineDetail: THREE.Texture, sunDirection: THREE.Vector3 }} opts
 * @returns {any}
 */
export function createSlickrockAlpineTsl(srcMat, { alpineDetail, sunDirection }) {
  const mat = new MeshBasicNodeMaterial();
  copyPbrProps(mat, srcMat);
  // * GFX-07-QA (RR-02): disable automatic post-colorNode vertexColor() multiply so white La Sal
  // * snow caps and valley air haze aren't multiplied by dark blue-slate vertex colors!
  mat.vertexColors = false;
  mat.fog = false;
  mat.defines = { USE_UV: "", SLICKROCK_ALPINE_SCREE: 1 };

  const uSun = uniform(sunDirection.clone());
  const vSnow = varying(attribute("snow", "float"));
  const vSnowCol = varying(attribute("snowCol", "vec3"));

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const alpineUv = vUv.mul(vec2(3.0, 1.0));
    const baseGrain = texture(alpineDetail, alpineUv).r;
    const screeGrain = texture(alpineDetail, alpineUv.mul(vec2(4.0, 7.0))).r;
    const gully = smoothstep(0.65, 0.88, mix(baseGrain, screeGrain, 0.14));
    const band = vSnow.mul(float(1.0).sub(vSnow)).mul(4.0);
    const localNormal = normalize(normalWorld);
    const leeSlope = smoothstep(0.12, 0.79, localNormal.y);
    let snowCover = smoothstep(
      0.21,
      0.82,
      vSnow.add(gully.sub(0.49).mul(float(0.31).add(band.mul(0.84)))).add(leeSlope.sub(0.5).mul(band).mul(0.19)),
    );
    snowCover = snowCover.mul(mix(float(0.35).add(smoothstep(0.66, 0.99, vSnow).mul(0.48)), float(1.0), gully));

    const sunFacing = smoothstep(-0.29, 0.9, dot(localNormal, uSun));
    const bearing = vUv.x.mul(68.0);
    const spur = float(41.0)
      .add(sin(bearing.mul(0.53)).mul(13.0))
      .add(sin(bearing.add(0.3)).mul(8.0))
      .add(baseGrain.sub(0.7).mul(15.0));
    const timber = float(1.0).sub(smoothstep(spur.sub(4.0), spur.add(2.0), positionWorld.y));
    const fold = smoothstep(0.6, 0.92, baseGrain.mul(0.68).add(screeGrain.mul(0.32)));

    let slate = vertexColor().rgb.mul(vec3(0.83, 0.95, 1.24)).mul(float(0.74).add(fold.mul(0.46)));
    slate = mix(slate, vec3(0.037, 0.088, 0.19).mul(float(0.69).add(fold.mul(0.64))), timber.mul(0.8));
    const snowLight = vSnowCol.mul(mix(vec3(0.44, 0.56, 0.78), vec3(1.26, 1.18, 1.10), sunFacing));
    let col = mix(slate.mul(float(0.56).add(sunFacing.mul(0.58))), snowLight, snowCover.mul(float(1.0).sub(timber.mul(0.87))))
      .mul(float(0.53).add(baseGrain.mul(0.44)).add(screeGrain.mul(0.17)));
    const valleyAir = float(1.0).sub(smoothstep(0.0, 65.0, positionWorld.y));
    col = mix(col, vec3(0.44, 0.55, 0.66), float(0.06).add(valleyAir.mul(0.12)));

    const { transmittance, inScatter } = evalCanyonAerialTsl(positionWorld);
    return col.mul(transmittance).add(inScatter);
  })();

  return mat;
}

/**
 * 5. Red Rock Rim Colorado River current shader (`riverMat`).
 * @param {THREE.MeshStandardMaterial} srcMat
 * @param {{ sunDirection: THREE.Vector3, currentMap: THREE.DataTexture }} opts
 * @returns {any}
 */
export function createSlickrockRiverTsl(srcMat, { sunDirection, currentMap }) {
  const u = {
    riverFlow: uniform(0.0),
    uSlickrockSun: uniform(sunDirection.clone()),
  };

  const mat = new MeshStandardNodeMaterial();
  copyPbrProps(mat, srcMat);
  mat.fog = false;

  const evalRiver = () => {
    const chUv = uv();
    const bank = smoothstep(0.07, 0.29, min(chUv.x, float(1.0).sub(chUv.x)));
    // Match the fixed bed, metre scales and seamless 128 s wrap in slickrockArt.
    const p = vec2(chUv.x.sub(.5).mul(16), positionWorld.z);
    const bed = texture(currentMap, p.div(vec2(36, 66)));
    const stream = p.add(bed.ba.sub(.5).mul(vec2(1.26, .65)));
    const swell = texture(currentMap, stream.sub(vec2(0, u.riverFlow.mul(3.25))).div(vec2(16, 32)));
    const churn = texture(currentMap, stream.sub(vec2(0, u.riverFlow.mul(3.5))).div(vec2(5, 8)).add(swell.ba.sub(.5).mul(.065)));
    const spray = texture(currentMap, stream.sub(vec2(0, u.riverFlow.mul(3.375))).div(vec2(2, 3)).add(churn.rg.mul(.055)));
    const bar = sin(chUv.y.mul(.93).add(sin(chUv.y.mul(.37)).mul(2.1)));
    const rapid = smoothstep(-.06, 1.05, bar.add(bed.b.sub(.5).mul(1.36))).mul(smoothstep(0, .53, bank));
    const bubbles = swell.b.mul(.43).add(churn.b.mul(.22)).add(bed.b.mul(.14))
      .add(swell.a.mul(.12)).add(churn.a.mul(.16)).add(spray.a.mul(.085));
    const froth = rapid.mul(smoothstep(.47, .79, bubbles));
    const slope = swell.rg.sub(.5).add(churn.rg.sub(.5).mul(.75))
      .add(spray.rg.sub(.5).mul(.45)).mul(rapid.mul(.57).add(.23));
    const tangent = dFdy(positionWorld).mul(dFdx(chUv.x)).sub(dFdx(positionWorld).mul(dFdy(chUv.x)));
    const axis = normalize(tangent.mul(sign(tangent.z)).add(vec3(0, 0, 1e-7)));
    const across = vec3(axis.z, 0, axis.x.negate());
    const waterNormal = normalize(vec3(0, 1, 0).add(axis.mul(slope.y).add(across.mul(slope.x)).mul(bank)));
    const pool = mix(vec3(.043, .116, .097), vec3(.055, .218, .20), bank)
      .mul(swell.b.mul(.33).add(bed.b.mul(.21)).add(churn.b.mul(.16)).add(.68));
    const aerated = mix(pool, vec3(.17, .47, .42), rapid.mul(bubbles).mul(.86));
    return { bank, waterNormal, base: mix(aerated, vec3(.8, .93, .86), froth) };
  };

  /** @type {ReturnType<typeof evalRiver> | null} */
  let riverCache = null;
  const getRiver = () => (riverCache ??= evalRiver());

  mat.colorNode = Fn(() => {
    const { base } = getRiver();
    const { transmittance } = evalCanyonAerialTsl(positionWorld);
    return base.mul(transmittance);
  })();

  mat.normalNode = Fn(() => {
    const { waterNormal } = getRiver();
    return normalize(mat3(cameraViewMatrix).mul(waterNormal));
  })();

  mat.emissiveNode = Fn(() => {
    const { bank, waterNormal } = getRiver();
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const ndv = clamp(dot(viewDir, waterNormal), 0.0, 1.0);
    const fresnel = float(0.02).add(pow(max(float(1.0).sub(ndv), float(1e-5)), float(5.0)).mul(0.62));
    const glint = pow(max(dot(reflect(u.uSlickrockSun.negate(), waterNormal), viewDir), float(1e-5)), float(95.0));
    const { transmittance, inScatter } = evalCanyonAerialTsl(positionWorld);
    const skyGlint = vec3(0.44, 0.58, 0.68).mul(fresnel).add(vec3(0.63, 0.48, 0.30).mul(glint).mul(bank).mul(0.48));
    return skyGlint.mul(transmittance).add(inScatter);
  })();

  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ===========================================================================
// SUNDIAL STATION (src/levels/zanzibarPlatform.js & src/effects/waterDeathFx.js)
// ===========================================================================

/**
 * 6. Sundial Station animated sunset ocean with curved wind swells, shoreline pillar/booth
 * wake foam, dusk Fresnel reflection, broken golden sun-path glint, AND integrated
 * 4-slot impact ripples (`waterDeathFx.js`).
 *
 * @param {THREE.MeshPhysicalMaterial} srcMat
 * @param {{
 *   sunDir: THREE.Vector3,
 *   detail: number,
 *   stationRadius: number,
 *   foamMap: THREE.Texture | null,
 *   skyMap: THREE.Texture,
 *   tuning: { waveScale: number, rippleStrength: number, glintIntensity: number },
 *   swells: typeof import("../levels/zanzibarPlatform.js").SUNDIAL_SWELLS,
 *   boothLegs: THREE.Vector3,
 *   sunDistance: number,
 *   sunHeight: number,
 * }} opts
 * @returns {{ material: any, oceanUniforms: any }}
 */
export function createSundialOceanTsl(srcMat, opts) {
  const mat = new MeshPhysicalNodeMaterial();
  copyPbrProps(mat, srcMat);

  const u = {
    uOceanTime: uniform(0.0),
    uOceanSunPower: uniform(1.0),
    uWaveScale: uniform(opts.tuning.waveScale),
    uRippleStrength: uniform(opts.tuning.rippleStrength),
    uGlintIntensity: uniform(opts.tuning.glintIntensity),
    // The seascape updates this vector in place as the sun moves.
    uOceanSunDir: uniform(opts.sunDir),
    uOceanDetail: uniform(opts.detail),
    uOceanStationRadius: uniform(opts.stationRadius),
    uBoothLegs: uniform(opts.boothLegs ? opts.boothLegs.clone() : new THREE.Vector3()),
    // * Integrated waterDeathFx impact-ripple uniforms (4 slots: xy=origin, z=startSec, w=strength).
    uRippleTime: uniform(0.0),
    uAmbientCaustic: uniform(0.0),
    uRipple0: uniform(new THREE.Vector4(0, 0, -1000, 0)),
    uRipple1: uniform(new THREE.Vector4(0, 0, -1000, 0)),
    uRipple2: uniform(new THREE.Vector4(0, 0, -1000, 0)),
    uRipple3: uniform(new THREE.Vector4(0, 0, -1000, 0)),
  };

  // Mirror sundialSwellsGLSL. Build the node graph once from the level's
  // wavelengths, then bend the geometry and reflection field together.
  /** @param {import("three/webgpu").Node<"vec2">} p */
  const bendWaves = (p) => {
    const bendPhase = vec2(
      dot(p, vec2(0.074, 0.105)).sub(u.uOceanTime.mul(0.31)),
      dot(p, vec2(-0.142, 0.047)).add(u.uOceanTime.mul(0.43)),
    );
    const pw = p.add(sin(bendPhase).mul(vec2(2.85, 2.15)));
    return { pw, bendPhase };
  };
  /** @param {import("three/webgpu").Node<"vec2">} pw @param {typeof opts.swells[number]} wave */
  const waveAt = (pw, wave) => {
    const d = vec2(wave.dx, wave.dz);
    const ph = dot(pw, d).mul(wave.k).sub(u.uOceanTime.mul(wave.speed)).add(wave.phase);
    return { d, w: exp(sin(ph).sub(1.0)), cosine: cos(ph) };
  };
  mat.positionNode = Fn(() => {
    const seaP = vec2(positionLocal.x, positionLocal.y.negate());
    const radius = length(seaP);
    const { pw } = bendWaves(seaP);
    /** @type {import("three/webgpu").Node<"float">} */
    let lift = float(0.0);
    /** @type {import("three/webgpu").Node<"vec2">} */
    let pinch = vec2(0.0, 0.0);
    for (const wave of opts.swells) {
      const { d, w, cosine } = waveAt(pw, wave);
      const amplitude = float(1.0).sub(smoothstep(wave.start, wave.end, radius)).mul(wave.height);
      lift = lift.add(w.sub(0.5).mul(amplitude));
      pinch = pinch.add(d.mul(cosine.mul(amplitude).mul(0.27)));
    }
    return positionLocal.add(vec3(pinch.x.negate(), pinch.y, lift).mul(u.uWaveScale));
  })();

  const ggx = (/** @type {any} */ ndh, /** @type {any} */ alpha) => {
    const a2 = alpha.mul(alpha);
    const d = ndh.mul(ndh).mul(a2.sub(1.0)).add(1.0);
    return a2.div(max(d.mul(d).mul(3.14159265), 1e-8));
  };

  /** Wind swells, capillary detail and gated impact ripples. */
  const evalOcean = () => {
    const p = positionWorld.xz;
    const t = u.uOceanTime;
    const toCam = cameraPosition.sub(positionWorld);
    const camDist = length(toCam);
    const vw = toCam.div(max(camDist, float(1e-4)));

    const farDamp = float(1.0).sub(smoothstep(145.0, 425.0, camDist));
    const midFade = float(1.0).sub(smoothstep(110.0, 365.0, camDist));
    const nearFade = float(1.0).sub(smoothstep(42.0, 240.0, camDist));

    const { pw, bendPhase } = bendWaves(p);
    let slope = /** @type {any} */ (vec2(0.0, 0.0));
    /** @type {import("three/webgpu").Node<"float">} */
    let crest = float(0.0);
    for (const [i, wave] of opts.swells.entries()) {
      const { d, w, cosine } = waveAt(pw, wave);
      const fade = i < 2 ? float(1.0) : i < 4 ? midFade : midFade.mul(u.uOceanDetail);
      slope = slope.add(d.mul(cosine.mul(w).mul(wave.slope).mul(fade)));
      crest = crest.add(w.sub(0.44).mul(wave.height).mul(fade));
    }
    const bendSlope = slope.mul(cos(bendPhase)).mul(vec2(2.85, 2.15));
    slope = slope.add(vec2(0.074, 0.105).mul(bendSlope.x)).add(vec2(-0.142, 0.047).mul(bendSlope.y));
    const detailP = pw.sub(slope.mul(1.25));
    slope = slope.mul(u.uWaveScale);

    let microSlope = /** @type {any} */ (vec2(0.0, 0.0));
    let foamNoise = /** @type {any} */ (vec2(0.5, 0.5));
    if (opts.foamMap) {
      const uvA = detailP.mul(0.063).add(vec2(-0.047, 0.028).mul(t));
      const detA = texture(opts.foamMap, uvA);
      const nA = detA.rg.sub(0.5).mul(2.0);
      const pRot = vec2(
        detailP.x.mul(0.7986).sub(detailP.y.mul(0.6018)),
        detailP.x.mul(0.6018).add(detailP.y.mul(0.7986)),
      );
      const uvB = pRot.mul(0.192).add(nA.mul(0.038)).add(vec2(-0.062, -0.027).mul(t));
      const detB = texture(opts.foamMap, uvB);
      const nBrot = detB.rg.sub(0.5).mul(2.0);
      const nB = vec2(
        nBrot.x.mul(0.7986).add(nBrot.y.mul(0.6018)),
        nBrot.x.mul(-0.6018).add(nBrot.y.mul(0.7986)),
      );
      const fineUV = detailP.mul(0.62).add(nB.mul(0.032)).add(vec2(-0.15, 0.10).mul(t));
      const fine = texture(opts.foamMap, fineUV).rg.mul(2.0).sub(1.0);
      const capillary = float(1.0).sub(smoothstep(22.0, 118.0, camDist))
        .mul(detA.b.mul(0.5).add(0.75)).mul(u.uOceanDetail);
      const detailSlope = nA.mul(midFade.mul(0.255)).add(nB.mul(nearFade.mul(0.235).mul(u.uOceanDetail)))
        .add(fine.mul(capillary.mul(0.12)));
      slope = slope.add(detailSlope.mul(u.uRippleStrength));
      microSlope = mix(nA.mul(midFade.mul(0.14)), nB.mul(nearFade.mul(0.13))
        .add(fine.mul(capillary.mul(0.21))), u.uOceanDetail).mul(u.uRippleStrength);
      foamNoise = vec2(
        mix(detA.b, detA.b.mul(0.62).add(detB.b.mul(0.38)), u.uOceanDetail),
        mix(detA.a, detB.a.mul(0.65).add(detA.a.mul(0.35)), u.uOceanDetail),
      );
    }

    slope = slope.mul(float(0.30).add(farDamp.mul(0.70)));

    // * Gated 4-slot live waterDeathFx impact ripples (zero ALU cost when idle).
    const rippleSlots = [u.uRipple0, u.uRipple1, u.uRipple2, u.uRipple3];
    const ripSlope = vec2(0.0, 0.0).toVar();
    for (const rSlot of rippleSlots) {
      If(rSlot.w.greaterThan(0.001), () => {
        const age = u.uRippleTime.sub(rSlot.z);
        If(age.greaterThanEqual(0.0).and(age.lessThanEqual(4.2)), () => {
          const delta = p.sub(rSlot.xy);
          const dist = length(delta);
          const radDir = delta.div(max(dist, float(1e-4)));
          const front = age.mul(9.5);
          const diff = dist.sub(front);
          const env = exp(diff.mul(diff).mul(-0.18)).mul(exp(age.mul(-0.85))).mul(rSlot.w);
          const wave = cos(dist.mul(1.65).sub(age.mul(12.0))).mul(env).mul(0.26);
          ripSlope.addAssign(radDir.mul(wave));
        });
      });
    }

    const totalSlope = slope.add(ripSlope);
    const baseN = normalize(vec3(totalSlope.x.negate(), float(1.0), totalSlope.y.negate()));
    const baseMicroN = normalize(baseN.add(vec3(microSlope.x.negate(), float(0.0), microSlope.y.negate())));
    const crestFactor = smoothstep(-0.52, 0.68, crest.add(foamNoise.x.sub(0.5).mul(0.48)));

    // * Fold 8 corner piles and 4 booth leg groups into one octant.
    const sector = vec2(max(abs(p.x), abs(p.y)), min(abs(p.x), abs(p.y)));
    const axis = vec2(0.92387953, 0.38268343);
    const perpAxis = vec2(-0.38268343, 0.92387953);
    const pile = vec2(dot(sector, axis).sub(u.uOceanStationRadius.sub(1.8)), dot(sector, perpAxis));
    const leg = vec2(abs(sector.x.sub(u.uBoothLegs.x)).sub(u.uBoothLegs.y), sector.y.sub(u.uBoothLegs.z));
    const dPile = length(max(abs(pile).sub(0.78), vec2(0.0, 0.0)));
    const dLeg = length(max(abs(leg).sub(0.28), vec2(0.0, 0.0))).mul(1.38);
    const dSolid = min(dPile, dLeg);

    // * Grounded octagonal deck shadow (slightly elongated away from the low sunset).
    const pShad = p.add(u.uOceanSunDir.xz.mul(4.2));
    const octShad = max(max(abs(pShad.x), abs(pShad.y)), abs(pShad.x).add(abs(pShad.y)).mul(0.70710678));
    const deckOct = max(sector.x, sector.x.add(sector.y).mul(0.70710678));
    const shade = max(
      float(1.0).sub(smoothstep(29.5, 35.5, octShad)).mul(0.85),
      float(1.0).sub(smoothstep(28.0, 32.5, deckOct)),
    );

    const worldN = baseN.toVar();
    const microN = baseMicroN.toVar();
    const totalFroth = float(0.0).toVar();
    const aeratedWake = float(0.0).toVar();

    If(dSolid.lessThan(4.5), () => {
      const surgeEnv = float(1.0).sub(smoothstep(0.0, 4.5, dSolid)).mul(0.24);
      const surgeCos = cos(dSolid.mul(3.4).sub(t.mul(2.5)).add(foamNoise.x.mul(2.4)));
      const pileDelta = axis.mul(pile.x).add(perpAxis.mul(pile.y));
      const legDelta = vec2(leg.x.mul(sign(sector.x.sub(u.uBoothLegs.x))), leg.y);
      const nearD0 = select(dPile.lessThan(dLeg), pileDelta, legDelta);
      const nearD = select(abs(p.x).greaterThan(abs(p.y)), nearD0, vec2(nearD0.y, nearD0.x)).mul(sign(p));
      const rad = nearD.div(max(length(nearD), float(0.08)));
      const surgeTilt = vec3(rad.x, float(0.0), rad.y).mul(surgeCos.mul(surgeEnv));
      worldN.assign(normalize(worldN.add(surgeTilt)));
      microN.assign(normalize(microN.add(surgeTilt)));
    });

    if (opts.foamMap) {
      If(dSolid.lessThan(7.8), () => {
        const flow = vec2(-0.36, 0.23).mul(t);
        const eddy = texture(opts.foamMap, p.add(flow).add(worldN.xz.mul(0.8)).div(14.0)).level(float(0.0));
        const fineFoam = texture(opts.foamMap, p.sub(flow.mul(0.55)).add(eddy.rg.sub(0.5).mul(1.4)).div(3.8)).level(float(0.0));
        const pileDelta = axis.mul(pile.x).add(perpAxis.mul(pile.y));
        const legDelta = vec2(leg.x.mul(sign(sector.x.sub(u.uBoothLegs.x))), leg.y);
        const local0 = select(dPile.lessThan(dLeg), pileDelta, legDelta);
        const localOriented = select(abs(p.x).greaterThan(abs(p.y)), local0, vec2(local0.y, local0.x)).mul(sign(p));
        const drift = dot(localOriented, vec2(0.84, -0.54));
        const across = dot(localOriented, vec2(0.54, 0.84)).add(eddy.b.sub(0.5).mul(1.8));
        const trail = smoothstep(-0.1, 1.1, drift)
          .mul(float(1.0).sub(smoothstep(1.2, 5.4, drift)))
          .mul(float(1.0).sub(smoothstep(0.10, 1.45, abs(across))))
          .mul(float(0.35).add(eddy.b.mul(0.85)));
        const breaker = float(0.5).add(float(0.5).mul(sin(dSolid.mul(3.6).sub(t.mul(2.5)).add(eddy.b.mul(3.6)).add(crest))));
        const reach = float(0.90).add(crestFactor.mul(1.55)).add(eddy.b.mul(1.15));
        const surge = float(1.0).sub(smoothstep(float(0.0), reach, dSolid)).mul(float(0.26).add(breaker.mul(0.62)).add(eddy.b.mul(0.32)));
        const collar = exp(dSolid.mul(-3.1)).mul(float(0.78).add(fineFoam.a.mul(0.42)));
        const organicBreakup = clamp(eddy.b.mul(0.45).add(fineFoam.a.mul(0.70)), 0.0, 1.0);
        const nearMask = float(1.0).sub(smoothstep(3.8, 7.4, dSolid));
        totalFroth.assign(
          smoothstep(0.30, 0.96, collar.add(surge.mul(0.74)).add(trail.mul(0.84)))
            .mul(smoothstep(0.20, 0.88, organicBreakup.add(collar.mul(0.48))))
            .mul(nearMask),
        );
        aeratedWake.assign(
          clamp(surge.mul(0.65).add(trail.mul(0.78)).add(exp(dSolid.mul(-1.4)).mul(0.45)).mul(nearMask), 0.0, 1.0),
        );
      });
    }

    // Organic swell-surge lacy surf along the octagonal hull waterline beneath the edge splashes.
    const dHull = abs(deckOct.sub(u.uOceanStationRadius.mul(0.9239).add(0.65)));
    const hullBand = float(1.0).sub(smoothstep(0.4, 4.8, dHull))
      .mul(smoothstep(u.uOceanStationRadius.mul(0.9239).sub(2.0), u.uOceanStationRadius.mul(0.9239).sub(0.1), deckOct));
    const hullBreaker = float(0.5).add(float(0.5).mul(sin(dHull.mul(2.4).sub(t.mul(2.1)).add(foamNoise.x.mul(4.6)).add(crest.mul(1.5)))));
    const hullLace = smoothstep(0.44, 0.88, foamNoise.y.mul(0.74).add(foamNoise.x.mul(0.34)));
    const hullSurge = hullBand.mul(hullLace).mul(float(0.14).add(hullBreaker.mul(0.56)))
      .mul(smoothstep(0.24, 0.90, crestFactor.add(0.20))).mul(0.40);
    aeratedWake.assign(clamp(aeratedWake.add(hullBand.mul(hullLace).mul(float(0.20).add(hullBreaker.mul(0.38))).mul(0.50)), 0.0, 1.0));
    totalFroth.assign(clamp(totalFroth.add(hullSurge.mul(float(1.0).sub(totalFroth))), 0.0, 0.92));

    const wcFade = float(1.0).sub(smoothstep(32.0, 145.0, camDist)).mul(u.uOceanDetail);
    const whitecap = smoothstep(0.76, 1.06, crestFactor.add(foamNoise.x.sub(0.5).mul(0.36)))
      .mul(smoothstep(0.56, 0.90, foamNoise.y))
      .mul(wcFade).mul(0.22);
    const froth = clamp(totalFroth.add(whitecap.mul(float(1.0).sub(totalFroth))), 0.0, 0.92);

    const depth = max(0.0, dSolid.add(foamNoise.x.sub(0.5).mul(1.6)));
    return { worldN, microN, vw, camDist, crestFactor, shade, deckOct, froth, aeratedWake, depth };
  };

  /** @type {ReturnType<typeof evalOcean> | null} */
  let oceanCache = null;
  const getOcean = () => (oceanCache ??= evalOcean());

  mat.normalNode = Fn(() => {
    const { worldN, vw } = getOcean();
    // r187 GTAO can pass a horizon cosine just outside [-1, 1] to acos on
    // edge-on waves. r188 clamps it. Bias only the lighting normal on r187
    // so the reflection and sun glints below keep the original wave slopes.
    const lightingN = THREE.REVISION === "187"
      ? worldN.add(vw.mul(max(float(0.03).sub(dot(worldN, vw)), 0.0)))
      : worldN;
    return normalize(mat3(cameraViewMatrix).mul(lightingN));
  })();

  // Keep the cart rim light from casting a second sun path across the ocean.
  mat.specularIntensity = 0.035;
  mat.colorNode = Fn(() => vec3(0.00015, 0.0007, 0.0012))();

  mat.roughnessNode = Fn(() => {
    const { froth } = getOcean();
    return mix(materialRoughness, float(0.88), froth);
  })();

  mat.emissiveNode = Fn(() => {
    const { worldN, microN, vw, camDist, crestFactor, shade, deckOct, froth, aeratedWake, depth } = getOcean();
    const ndv = clamp(dot(worldN, vw), 0.0, 1.0);
    const f1 = float(1.0).sub(ndv);
    const f2 = f1.mul(f1);
    const fresnel = float(0.02).add(f2.mul(f2).mul(f1).mul(float(0.98).sub(materialRoughness.mul(0.38))));

    const sunPosWorld = u.uOceanSunDir.mul(opts.sunDistance).add(vec3(0.0, opts.sunHeight, 0.0));
    const sunL = normalize(sunPosWorld.sub(positionWorld));

    // Deep maritime absorption with restrained coastal jade near supports (never swimming-pool cyan).
    const shallow = exp(depth.mul(-0.34).div(ndv.add(0.42)));
    const deepWater = mix(vec3(0.0022, 0.0125, 0.028), vec3(0.0085, 0.040, 0.054), crestFactor)
      .add(vec3(0.0055, 0.044, 0.046).mul(shallow));
    const sssDir = normalize(sunL.add(worldN.mul(0.42)));
    const sssBack0 = max(dot(vw, sssDir.negate()), float(0.0));
    const sssBack = sssBack0.mul(sssBack0).mul(sssBack0);
    const sssSide = max(dot(worldN, sunL), float(0.0)).mul(0.24).add(0.10);
    const sssDist = float(1.0).sub(smoothstep(125.0, 320.0, camDist));
    const sssAmt = smoothstep(0.34, 0.96, crestFactor)
      .mul(sssBack.mul(1.15).add(sssSide.mul(0.18)))
      .mul(sssDist).mul(float(1.0).sub(shade.mul(0.86)));
    const sssTint = mix(vec3(0.010, 0.102, 0.092), vec3(0.076, 0.172, 0.098), sssBack);
    const waterBody = deepWater.add(sssTint.mul(sssAmt)).mul(float(1.0).sub(shade.mul(0.58)))
      .mul(float(1.0).sub(fresnel.mul(0.88)));

    // Same dome and UV convention as WebGL. An explicit mip filters the longitude seam.
    const refl = reflect(vw.negate(), worldN);
    const ry = min(abs(refl.y), 1.0);
    const reflAz = select(dot(refl.xz, refl.xz).greaterThan(1e-10), atan(refl.z, refl.x), float(0.0));
    const skyUv = vec2(float(0.5).sub(reflAz.mul(0.15915494)), asin(ry).mul(0.31830989).add(0.5));
    const skyLod = materialRoughness.mul(4.4).add(0.35).add(smoothstep(45.0, 260.0, camDist).mul(1.15));
    const sky = texture(opts.skyMap, skyUv).level(skyLod).rgb;
    const solar = max(dot(refl, sunL), 0.0);
    const glow = solar.mul(solar).mul(solar).mul(solar);
    let skyRefl = sky.mul(vec3(1.03, 0.94, 0.96)).add(vec3(0.026, 0.034, 0.078))
      .add(vec3(0.68, 0.35, 0.082).mul(glow.mul(glow)).mul(exp(ry.mul(-7.2))).mul(u.uOceanSunPower));

    const rimGlow = exp(abs(deckOct.sub(u.uOceanStationRadius.mul(0.9239).sub(0.5))).mul(-0.45))
      .mul(float(1.0).sub(smoothstep(55.0, 115.0, camDist)));
    skyRefl = skyRefl.add(vec3(0.28, 0.14, 0.028).mul(rimGlow).mul(float(0.45).add(crestFactor.mul(0.55))));
    const skyTerm = skyRefl.mul(fresnel).mul(float(0.74).add(crestFactor.mul(0.24)))
      .mul(float(1.0).sub(shade.mul(0.78))).mul(float(1.0).sub(froth.mul(0.85)));

    // 3) Multi-lobe distance-AA GGX sun glitter column (broken liquid-gold wave facets + sparks).
    const oceanH = normalize(sunL.add(vw));
    const ndh = max(dot(worldN, oceanH), float(0.0));
    const microNdh = max(dot(microN, oceanH), float(0.0));
    const sunFade = float(1.0).sub(smoothstep(295.0, 445.0, camDist));
    const aBroad = clamp(materialRoughness.mul(0.56).add(camDist.mul(0.00022)), 0.075, 0.20);
    const aSharp = clamp(materialRoughness.mul(0.170).add(camDist.mul(0.00018)), 0.017, 0.092);
    const aSpark = clamp(materialRoughness.mul(0.072).add(camDist.mul(0.00013)), 0.0085, 0.052);
    const crestGlint = float(0.35).add(crestFactor.mul(0.85));
    const sunSpecRaw = vec3(0.86, 0.27, 0.045).mul(ggx(ndh, aBroad).mul(0.068))
      .add(vec3(1.18, 0.60, 0.16).mul(ggx(microNdh, aSharp).mul(float(0.015).add(u.uOceanDetail.mul(0.010))).mul(crestGlint)))
      .add(vec3(1.50, 1.16, 0.72).mul(ggx(microNdh, aSpark).mul(u.uOceanDetail.mul(0.0048)).mul(crestGlint)));
    const sunSpec = sunSpecRaw.mul(u.uGlintIntensity).mul(u.uOceanSunPower).div(sunSpecRaw.r.mul(0.26).add(1.0))
      .mul(sunFade).mul(float(1.0).sub(shade.mul(0.88))).mul(float(1.0).sub(froth));

    // 4) Grounded submerged aerated turbulence + directional golden-hour foam shading.
    const wakeCol = vec3(0.008, 0.044, 0.046).mul(aeratedWake)
      .mul(float(1.0).sub(shade.mul(0.86))).mul(float(1.0).sub(froth.mul(0.55)));
    const foamSun = smoothstep(-0.25, 0.75, dot(worldN, sunL));
    const litFoam = mix(vec3(0.52, 0.37, 0.34), vec3(1.04, 0.74, 0.50), foamSun);
    const foamCol = mix(litFoam, vec3(0.14, 0.17, 0.23), shade.mul(0.84));
    const diffuseBase = mix(waterBody.add(wakeCol), foamCol, froth);
    return diffuseBase.add(skyTerm).add(sunSpec);
  })();

  const oceanUniforms = makeUniformProxy(u);
  // * Expose compatible userData hooks so waterDeathFx.js updates ripples cleanly on WebGPU.
  mat.userData.sundialOceanPatched = true;
  mat.userData.sundialOceanUniforms = oceanUniforms;
  mat.userData.waterRipplePatched = true;
  mat.userData.waterRippleUniforms = {
    uRippleData: {
      /** @type {THREE.Vector4[]} */
      value: [u.uRipple0.value, u.uRipple1.value, u.uRipple2.value, u.uRipple3.value],
    },
    uRippleTime: oceanUniforms.uRippleTime,
    uAmbientCaustic: oceanUniforms.uAmbientCaustic,
  };
  /** @type {any} */ (mat).uniforms = oceanUniforms;
  return { material: mat, oceanUniforms };
}

/**
 * 7. Sundial Station distant waterfront skyline mist fade (`cityMat` & `winMat`).
 * @param {THREE.MeshBasicMaterial | THREE.MeshStandardMaterial} srcMat
 * @returns {any}
 */
export function createSundialWaterfrontMistTsl(srcMat) {
  const mat = new MeshBasicNodeMaterial();
  copyPbrProps(mat, srcMat);
  mat.transparent = true;
  const baseOpacity = float(srcMat.opacity ?? 1.0);
  const vCoast = varying(positionLocal.xy);

  mat.opacityNode = Fn(() => {
    const wave = sin(vCoast.x.mul(0.14)).mul(3.8).add(cos(vCoast.x.mul(0.31)).mul(2.1));
    const mist = smoothstep(-1.0, 26.0, vCoast.y.add(wave));
    return baseOpacity.mul(mist);
  })();

  return mat;
}

/**
 * 8. Water-death splash crown & underwater detonation geyser plume (`waterDeathFx.js`).
 * @param {THREE.Color} baseColor
 * @param {THREE.Color} rimColor
 * @param {number} seed
 * @param {number} mode
 * @returns {any}
 */
export function createWaterPlumeTsl(baseColor, rimColor, seed, mode) {
  const u = {
    uProgress: uniform(0.0),
    uSeed: uniform(seed),
    uMode: uniform(mode),
    uOpacity: uniform(0.0),
    uBaseColor: uniform(baseColor.clone()),
    uRimColor: uniform(rimColor.clone()),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const angV = uv().x.mul(6.2831853);
  const hV = uv().y;
  const lobesV = sin(angV.mul(mix(float(7.0), float(5.0), u.uMode)).add(u.uSeed))
    .add(cos(angV.mul(13.0).sub(u.uSeed.mul(1.4)).sub(u.uProgress.mul(4.5))).mul(0.55));
  const vCrest = varying(lobesV.mul(0.5).add(0.5));

  mat.positionNode = Fn(() => {
    const flare = hV.mul(hV).mul(float(0.14).add(u.uProgress.mul(mix(float(0.28), float(0.16), u.uMode))))
      .mul(float(0.65).add(lobesV.mul(0.35)));
    const ripple = sin(hV.mul(11.0).sub(u.uProgress.mul(10.5)).add(angV.mul(3.0)).add(u.uSeed)).mul(0.055).mul(hV);
    const radial = vec3(positionLocal.x, float(0.0), positionLocal.z);
    const rLen = length(radial);
    const rDir = select(rLen.greaterThan(1e-4), radial.div(max(rLen, float(1e-4))), vec3(1.0, 0.0, 0.0));
    const disp = positionLocal.add(rDir.mul(flare.add(ripple)));
    const dy = lobesV.mul(0.16).sub(0.16).mul(hV);
    return vec3(disp.x, disp.y.add(dy), disp.z);
  })();

  const waterFroth = (/** @type {any} */ p) => {
    const a = sin(p.x.mul(1.1).add(sin(p.y.mul(0.9)))).mul(cos(p.y.mul(1.3).sub(cos(p.x.mul(0.8)))));
    const b = sin(p.x.mul(2.3).sub(p.y.mul(1.7)).add(1.4)).mul(0.55);
    const c = cos(p.x.mul(3.9).add(p.y.mul(2.9)).sub(0.8)).mul(0.3);
    return clamp(a.add(b).add(c).mul(0.34).add(0.52), 0.0, 1.0);
  };

  const outNode = Fn(() => {
    const vUv = uv();
    const ndv = abs(dot(normalize(normalView), normalize(positionViewDirection)));
    const fresnel = pow(max(float(1.0).sub(ndv), float(1e-5)), float(1.9));

    const flowUv = vec2(vUv.x.mul(mix(float(43.0), float(49.0), u.uMode)).add(u.uSeed.mul(0.3)), vUv.y.mul(5.2).sub(u.uProgress.mul(6.8)));
    const froth = waterFroth(flowUv);
    const fine = waterFroth(flowUv.mul(3.6).add(vec2(float(2.1), u.uProgress.mul(-3.6))));
    const ribbons = float(0.55).add(float(0.45).mul(sin(vUv.x.mul(6.2831853).mul(mix(float(8.0), float(10.0), u.uMode)).add(froth.mul(3.2)).add(u.uSeed))));
    const body = clamp(smoothstep(0.14, 0.92, froth.mul(0.58).add(fine.mul(0.38)).add(ribbons.mul(0.22)).add(vCrest.mul(0.12))), 0.0, 1.0);

    const topCutoff = body.mul(0.48).add(0.26).add(vCrest.mul(0.29)).sub(u.uProgress.mul(0.25));
    const topMask = float(1.0).sub(smoothstep(topCutoff.sub(0.05), topCutoff.add(0.02), vUv.y));
    const baseMask = smoothstep(0.0, 0.095, vUv.y);
    const threshold = vUv.y.mul(0.42).add(0.08).add(u.uProgress.mul(0.46));
    const erode = smoothstep(threshold.sub(0.08), threshold.add(0.08), body.mul(0.63).add(fine.mul(0.37)));
    const mask = topMask.mul(baseMask).mul(erode);

    const foamCap = smoothstep(0.45, 0.92, vUv.y).mul(0.45).add(smoothstep(0.55, 0.88, body).mul(0.55));
    let col = mix(u.uBaseColor, vec3(1.0, 0.98, 0.95), clamp(foamCap.mul(0.72), 0.0, 0.85));
    col = mix(col, u.uRimColor.mul(1.35), clamp(fresnel.mul(0.78).add(u.uMode.mul(0.18)), 0.0, 0.92));
    col = min(col.mul(float(0.95).add(fresnel.mul(0.55))), vec3(2.2, 2.2, 2.2));

    const alpha = clamp(mask.mul(u.uOpacity).mul(float(0.34).add(fresnel.mul(0.44)).add(foamCap.mul(0.30))), 0.0, 0.96);
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 9. Water-death expanding caustic ripple disc overlay (`waterDeathFx.js`).
 * @param {boolean} lowQ
 * @param {number} opacity
 * @param {THREE.Color} color
 * @returns {any}
 */
export function createWaterRippleOverlayTsl(lowQ, opacity, color) {
  const u = {
    uProgress: uniform(0.0),
    uIntensity: uniform(opacity),
    uColor: uniform(color.clone()),
    uBands: uniform(lowQ ? 2.0 : 4.0),
    uCaustic: uniform(lowQ ? 0.0 : 1.0),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
  });

  const causticField = (/** @type {any} */ p, /** @type {any} */ t) => {
    const q = p.mul(9.0);
    const a1 = sin(q.x.add(t.mul(2.1))).mul(sin(q.y.mul(1.3).sub(t.mul(1.7))));
    const a2 = sin(q.x.mul(1.4).sub(q.y).add(t.mul(2.8))).mul(0.65);
    const r = vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8)));
    const a3 = sin(r.x.mul(1.7).add(t.mul(1.9))).mul(sin(r.y.mul(1.5).sub(t.mul(2.4)))).mul(0.55);
    return clamp(a1.add(a2).add(a3).mul(0.5).add(0.5), 0.0, 1.0);
  };

  const outNode = Fn(() => {
    const p = uv().sub(0.5);
    const pLen = length(p);
    const d = pLen.mul(2.0);
    const ang = select(pLen.greaterThan(1e-5), atan(p.y, p.x), float(0.0));
    const disc = float(1.0).sub(smoothstep(0.92, 1.0, d));

    const rings = float(0.0).toVar();
    for (let i = 0; i < 4; i += 1) {
      const enabled = step(float(i), u.uBands.sub(0.5));
      const phase = clamp(u.uProgress.mul(1.15).sub(i * 0.12), 0.0, 1.0);
      const band = abs(d.sub(phase));
      const width = float(0.012 + i * 0.004).add(phase.mul(0.009));
      const w2 = width.mul(width);
      const crest = exp(band.mul(band).negate().div(w2));
      const trailOff = band.sub(width.mul(1.4));
      const trail = exp(trailOff.mul(trailOff).negate().div(w2.mul(2.5))).mul(0.35);
      rings.assign(max(rings, crest.add(trail).mul(float(1.0).sub(phase)).mul(1.0 - i * 0.18).mul(enabled)));
    }
    const ringEnergy = rings.mul(smoothstep(0.0, 0.12, d)).mul(disc);

    const t = u.uProgress.mul(6.5);
    const field = causticField(p.mul(float(1.0).add(u.uProgress.mul(0.8))), t);
    const spokes = float(0.55).add(float(0.45).mul(sin(ang.mul(7.0).sub(t.mul(1.4)).add(d.mul(10.0)))));
    const caust = pow(max(field, float(1e-5)), float(2.4)).mul(spokes).mul(ringEnergy).mul(step(float(0.5), u.uCaustic));

    const energy = ringEnergy.mul(0.48).add(caust.mul(0.78));
    const alpha = clamp(energy.mul(u.uIntensity).mul(float(1.0).sub(u.uProgress)), 0.0, 0.5);
    const col = mix(u.uColor, vec3(1.0, 0.93, 0.78), min(caust, 1.0));
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// Value noise shared by the brush marks and the angular profile of the mist bank.
/** @param {import("three/webgpu").Node<"vec2">} p */
function stationGrain(p){
  const h=fract(vec3(p.x,p.y,p.x).mul(vec3(.1031,.11369,.13787)));
  const v=h.add(dot(h,h.yzx.add(19.19)));
  return fract(v.x.add(v.y).mul(v.z));
}
/** @param {import("three/webgpu").Node<"vec2">} p */
function stationNoise(p){
  const i=floor(p), f=fract(p);
  const w=f.mul(f).mul(float(3).sub(f.mul(2)));
  return mix(mix(stationGrain(i),stationGrain(i.add(vec2(1,0))),w.x),
    mix(stationGrain(i.add(vec2(0,1))),stationGrain(i.add(1)),w.x),w.y);
}

/**
 * Keep the ocean displacement, splash uniforms and waterfront opacity on the existing nodes.
 * @param {any} src
 * @param {string} kind
 * @param {THREE.Vector3} direction
 */
export function finishStationTsl(src,kind,direction){
  const mat=src.isNodeMaterial?src:src.isMeshPhysicalMaterial?new MeshPhysicalNodeMaterial():
    src.isMeshStandardMaterial?new MeshStandardNodeMaterial():new MeshBasicNodeMaterial();
  if(mat!==src)copyPbrProps(mat,src);
  const sun=uniform(direction);
  const delta=positionWorld.sub(cameraPosition);
  const ray=normalize(delta);
  if(kind==="metal"){
    const plate=positionWorld.xz.add(positionWorld.y.mul(vec2(.84,.63)));
    const pit=stationNoise(plate.mul(23));
    const brush=stationNoise(plate.mul(vec2(1.8,66)));
    const oxide=smoothstep(.54,.78,stationNoise(plate.mul(1.32)).mul(.56).add(pit.mul(.25)).add(brush.mul(.19)));
    const mask=float(1).sub(smoothstep(14,44,length(delta)));
    const polish=smoothstep(.36,.8,brush.mul(.43).add(stationNoise(plate.mul(.72)).mul(.57)));
    const tint=vec3(1.12,1.10,1.07).add(brush.sub(.5).mul(.27)).add(pit.sub(.5).mul(.28));
    mat.colorNode=mix(materialColor.rgb.mul(mix(vec3(1),tint,mask)),vec3(.31,.104,.037),oxide.mul(mask).mul(.39));
    const rough=mix(materialRoughness,clamp(materialRoughness.add(oxide.mul(.18)).sub(polish.mul(.23)),.26,.96),mask);
    const metal=mix(materialMetalness,clamp(materialMetalness.add(polish.mul(.24)).sub(oxide.mul(.42)),.05,.93),mask);
    mat.roughnessNode=rough;
    mat.metalnessNode=metal;
    mat.outputNode=Fn(()=>{
      const normal=normalize(normalWorld);
      const key=normalize(vec3(sun.x,.175,sun.z));
      const nl=max(dot(normal,key),0);
      const lobe=pow(max(dot(normal,normalize(key.sub(ray))),float(1e-5)),mix(float(99),float(15),rough));
      const edge=pow(max(float(1).sub(clamp(dot(normal,ray.negate()),0,1)),float(1e-5)),3);
      const gleam=nl.mul(.046).add(metal.mul(.48).add(.15).mul(lobe).mul(float(1).sub(rough.mul(.68)))).add(edge.mul(.19).mul(nl));
      return vec4(output.rgb.add(vec3(1,.56,.21).mul(gleam)),output.a);
    })();
    return mat;
  }
  mat.outputNode=Fn(()=>{
    let color=output.rgb;
    if(kind==="sky"){
      const horizon=exp(abs(ray.y.sub(.035)).mul(-6));
      const light=pow(max(dot(ray,normalize(vec3(sun.x,.03256,sun.z))),float(1e-5)),5);
      const sunset=mix(vec3(.19,.42,.74),vec3(1,.37,.115),horizon);
      const sky=color.mul(vec3(1.14,.96,1.04)).add(sunset.mul(.23)).add(vec3(1,.51,.145).mul(light).mul(horizon).mul(.35));
      color=mix(color,sky,float(1).sub(pow(max(light,float(1e-5)),9).mul(.64)));
    }
    const range=length(delta.xz);
    const bearing=delta.xz.div(max(range,.001));
    const facing=max(0,dot(bearing,sun.xz));
    const bank=stationNoise(bearing.mul(7.5)).sub(.5).mul(.72)
      .add(stationNoise(bearing.mul(21).add(vec2(3.1,1.7))).sub(.5).mul(.28));
    const height=ray.y.add(cameraPosition.y.add(6).div(415)).add(bank.mul(.013))
      .add(stationNoise(bearing.mul(38)).sub(.5).mul(.004));
    const low=exp(pow(max(abs(height).mul(bank.mul(4.5).add(17.5)),float(1e-5)),1.38).negate());
    const seaAlt=max(float(0),positionWorld.y.add(6));
    const mistPatch=stationNoise(positionWorld.xz.mul(.011).add(vec2(1.7,-2.3)));
    const mistFine=stationNoise(positionWorld.xz.mul(.029).add(vec2(-4.2,2.9)));
    const mistOrg=mistPatch.mul(.68).add(mistFine.mul(.32));
    const seaMist=exp(seaAlt.negate().div(mistOrg.mul(9.5).add(bank.mul(5.5)).add(14.5)));
    const upperHaze=exp(seaAlt.negate().div(64));
    const dusk=mix(vec3(.66,.225,.215),vec3(1.36,.425,.135),pow(max(facing,float(1e-5)),4.5))
      .add(vec3(.42,.20,.065).mul(pow(max(facing,float(1e-5)),36)));
    const veil=mix(vec3(.44,.165,.195),dusk,max(low,seaMist.mul(.75)).mul(.58).add(.42));
    const far=smoothstep(95,395,range), coast=smoothstep(55,215,range);
    const blanket=seaMist.mul(far.mul(.46).add(.36)).mul(coast).mul(mistOrg.mul(.34).add(.78));
    const depth=far.mul(.15).add(coast.mul(.05)).add(upperHaze.mul(far).mul(.11));
    const waterMist=smoothstep(105,415,range).mul(low.mul(.76).add(.24))
      .add(smoothstep(62,205,range).mul(mistOrg.mul(.08).add(.05)).mul(float(1).sub(far.mul(.55))));
    const opacity=kind==="sky"?low.mul(.90).add(exp(abs(height).mul(-5.8)).mul(.06)):
      kind==="water"?clamp(waterMist,0,1):
        float(1).sub(float(1).sub(blanket).mul(float(1).sub(depth)));
    return vec4(mix(color,veil,clamp(opacity,0,1)),output.a);
  })();
  return mat;
}

/** @param {THREE.Vector3} sun @param {{value:number}} clock */
export function createStationDustTsl(sun,clock){
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
  mat.forceSinglePass=true;
  const t=uniform(0).onRenderUpdate(()=>clock.value);
  const scale=attribute("particleScale","float");
  const p=attribute("particleOrigin","vec3").add(vec3(.94,0,-.48).mul(t));
  const wrapped=mod(p.xz.add(49),98).sub(49);
  const center=vec3(wrapped.x,p.y.add(sin(wrapped.x.mul(1.6).add(t)).mul(.14)),wrapped.y);
  const d=cameraViewMatrix.mul(vec4(center,1)).z.negate();
  mat.positionNode=Fn(()=>{
    const pixels=clamp(scale.mul(42).div(max(d,1)),1,6);
    const worldSize=pixels.mul(max(d,0)).mul(2).div(viewportSize.y.mul(cameraProjectionMatrix.mul(vec4(0,1,0,0)).y));
    return center.add(cameraWorldMatrix.mul(vec4(positionLocal.mul(worldSize),0)).xyz);
  })();
  const facing=max(dot(normalize(center.sub(cameraPosition)),uniform(sun)),0);
  const strength=smoothstep(2,5,d).mul(float(1).sub(smoothstep(13,36,d)))
    .mul(facing.mul(facing).mul(.84).add(.16)).mul(scale).mul(.68);
  mat.colorNode=vec3(1,.67,.30);
  const soft=float(1).sub(smoothstep(0,.46,length(uv().sub(.5))));
  mat.opacityNode=varying(strength).mul(soft.mul(soft));
  return mat;
}
