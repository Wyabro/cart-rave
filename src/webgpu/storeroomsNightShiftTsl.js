/**
 * storeroomsNightShiftTsl.js — Lazy TSL material builders for Storerooms & Night Shift
 * WebGPU Ultra parity (M4 GFX-07).
 *
 * Imported ONLY by `src/webgpu/webgpuBackend.js` (0 KB on WebGL). Every builder returns a
 * Three.js NodeMaterial with a WebGL-compatible `.uniforms` proxy so existing per-frame
 * update loops remain unchanged.
 */

import * as THREE from "three";
import { scaleMirror } from "./sceneScale.js";
import { BatchedRenderer as WebGpuBatch } from "three.quarks/webgpu";
import {
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  MeshPhysicalNodeMaterial,
  PointsNodeMaterial,
} from "three/webgpu";
import {
  reflector, screenUV, Fn,
  If,
  Loop,
  uniform,
  uniformArray,
  uv,
  attribute,
  texture,
  float,
  vec2,
  vec3,
  vec4,
  mat3,
  varying,
  positionGeometry,
  positionLocal,
  positionView,
  positionWorld,
  normalGeometry,
  normalWorld,
  normalView,
  positionViewDirection,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  instanceColor,
  abs,
  asin,
  atan,
  clamp,
  cos,
  dot,
  exp,
  floor,
  fract,
  fwidth,
  length,
  log2,
  max,
  min,
  mix,
  mod,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
  sqrt,
  step,
} from "three/tsl";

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
 * Copies standard PBR properties from a Three.js `MeshStandardMaterial` / `MeshPhysicalMaterial`
 * onto a `NodeMaterial`.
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
// STOREROOMS (src/levels/backroomsSupermarket.js)
// ===========================================================================

/**
 * 1. Storerooms ceiling plane with crisp recessed-plenum gap cutouts.
 * @param {THREE.MeshStandardMaterial} srcMat
 * @param {number[][]} gapSpots
 * @param {number} gapHalf
 * @returns {any}
 */
export function createStoreroomsCeilingTsl(srcMat, gapSpots, gapHalf) {
  const mat = new MeshStandardNodeMaterial();
  copyPbrProps(mat, srcMat);
  mat.alphaTest = 0.5;

  const halfF = float(gapHalf);
  mat.opacityNode = Fn(() => {
    const xz = positionWorld.xz;
    const inside = float(0.0).toVar();
    for (const [gx, gz] of gapSpots) {
      const cheb = max(abs(xz.x.sub(gx)), abs(xz.y.sub(gz)));
      inside.assign(max(inside, step(cheb, halfF)));
    }
    return float(1.0).sub(inside);
  })();

  mat.userData.storeroomsCeilingGapPatched = true;
  return mat;
}

/**
 * 2. Storerooms subtle fluorescent air-haze cones (NormalBlending, toneMapped, non-blooming).
 * @param {number} fogDensity
 * @returns {any}
 */
export function createStoreroomsAirHazeTsl(fogDensity) {
  const u = {
    uFogDensity: uniform(fogDensity),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
    fog: false,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const ndv = abs(dot(normalize(normalWorld), viewDir));
    const edgeFade = pow(max(clamp(ndv, 0.0, 1.0), float(1e-5)), float(1.75));
    const vertFade = smoothstep(0.0, 0.55, vUv.y).mul(smoothstep(1.0, 0.78, vUv.y));
    const dist = length(cameraPosition.sub(positionWorld));
    const fd = u.uFogDensity.mul(dist);
    const fogAtten = exp(fd.mul(fd).negate());
    const alpha = edgeFade.mul(vertFade).mul(fogAtten).mul(0.036);
    return vec4(vec3(0.84, 0.79, 0.64), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 3. Storerooms inward suction drift motes (PointsNodeMaterial).
 * @param {number} inner
 * @param {number} outer
 * @returns {any}
 */
export function createStoreroomsSuctionDriftTsl(inner, outer) {
  const u = {
    uTime: uniform(0.0),
    uInner: uniform(inner),
    uOuter: uniform(outer),
  };

  const mat = new PointsNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: true,
    sizeAttenuation: false,
  });

  const aFlowNormal = attribute("aFlowNormal", "vec2");
  const aLane = attribute("aLane", "float");
  const aPhase = attribute("aPhase", "float");
  const aSpeed = attribute("aSpeed", "float");
  const aLift = attribute("aLift", "float");
  const aSize = attribute("aSize", "float");

  const travelNode = fract(aPhase.add(u.uTime.mul(aSpeed)));

  mat.positionNode = Fn(() => {
    const cheb = mix(u.uOuter, u.uInner, travelNode);
    const tangent = vec2(aFlowNormal.y.negate(), aFlowNormal.x);
    const baseXZ = positionLocal.xz
      .add(aFlowNormal.mul(cheb))
      .add(tangent.mul(aLane).mul(cheb))
      .add(tangent.mul(sin(u.uTime.mul(0.7).add(aPhase.mul(6.28318))).mul(0.08)));
    const y = aLift.add(sin(u.uTime.mul(0.9).add(aPhase.mul(12.56636))).mul(0.07));
    return vec3(baseXZ.x, y, baseXZ.y);
  })();

  mat.sizeNode = clamp(aSize.mul(float(840.0).div(max(float(1.0), positionView.z.negate()))), 5.0, 24.0);

  const vAlpha = varying(
    smoothstep(0.0, 0.18, travelNode).mul(float(1.0).sub(smoothstep(0.72, 1.0, travelNode))),
  );

  mat.colorNode = vec3(1.5, 1.12, 0.48);
  mat.opacityNode = Fn(() => {
    const pt = uv().mul(2.0).sub(1.0);
    const soft = float(1.0).sub(smoothstep(0.22, 1.0, length(pt)));
    return clamp(soft.mul(vAlpha), 0.0, 1.0);
  })();
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 4. Storerooms inward suction vortex annulus around void pits.
 * @param {number} inner
 * @param {number} outer
 * @returns {any}
 */
export function createStoreroomsSuctionVortexTsl(inner, outer) {
  const u = {
    uTime: uniform(0.0),
    uInner: uniform(inner),
    uOuter: uniform(outer),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const vPos = varying(positionLocal.xz);

  const outNode = Fn(() => {
    const cheb = max(abs(vPos.x), abs(vPos.y));
    const bandBase = float(1.0).sub(smoothstep(u.uInner, u.uOuter, cheb));
    const lipFloor = mix(float(0.50), float(1.0), smoothstep(u.uInner, u.uInner.add(0.25), cheb));
    const bandRaw = bandBase.mul(lipFloor);
    const band = pow(max(bandRaw, float(1e-5)), float(1.35)).mul(step(float(0.003), bandRaw));

    const r = length(vPos);
    const theta = atan(vPos.y, vPos.x);

    const spiralRaw = float(0.5).add(float(0.5).mul(sin(theta.mul(5.0).add(r.mul(2.8)).add(u.uTime.mul(2.1)))));
    const spiral = pow(max(spiralRaw, float(1e-5)), float(3.35));
    const counterRaw = float(0.5).add(float(0.5).mul(sin(theta.mul(-3.0).add(r.mul(4.6)).add(u.uTime.mul(1.25)))));
    const counter = counterRaw.mul(counterRaw).mul(0.23);

    const breathe = float(0.82).add(float(0.18).mul(sin(u.uTime.mul(0.66))));
    const glow = band.mul(spiral.mul(0.6).add(counter).add(0.07)).mul(breathe);

    const col = mix(vec3(0.14, 0.12, 0.03), vec3(1.0, 0.62, 0.18), spiral);
    return vec4(col.mul(glow).mul(0.85), clamp(glow.mul(0.36), 0.0, 1.0));
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ===========================================================================
// NIGHT SHIFT (src/levels/nightShiftMaterials.js & nightShiftVisuals.js)
// ===========================================================================

/**
 * Deterministic 2D hash matching `nsHash21` in `nightShiftMaterials.js`.
 * @param {any} p
 */
function nsHash21(p) {
  const q = /** @type {any} */ (fract(p.mul(vec2(234.34, 435.345))));
  const d = dot(q, q.add(vec2(34.23, 34.23)));
  const r = vec2(q.x.add(d), q.y.add(d));
  return fract(r.x.mul(r.y));
}

/**
 * 5. Night Shift facade bays and roofing. Match applySkylineFacadeShader in nightShiftMaterials.
 * @param {THREE.MeshPhysicalMaterial} srcMat
 * @param {{ emissiveGain: number, coolTint: [number, number, number], facadeMap: THREE.DataTexture, arena?: boolean }} config
 * @returns {any}
 */
export function createNightShiftSkylineTsl(srcMat, { emissiveGain, coolTint, facadeMap, arena = false }) {
  const mat = new MeshPhysicalNodeMaterial();
  copyPbrProps(mat, srcMat);

  const uEmissiveGain = uniform(emissiveGain);
  const uCoolTint = uniform(new THREE.Vector3(...coolTint));

  // Use the original unit box so the instance transform is applied only once.
  const nsScale = attribute("aNsScale", "vec3");
  const nsOrigin = attribute("aNsOrigin", "vec2");
  const layout = attribute("aNsLayout", "vec4");
  const wallTint = varying(attribute("aNsWallTint", "vec3"));
  const across = positionGeometry.xz.add(arena ? 0 : 0.5).mul(layout.xy);
  const along = select(abs(normalGeometry.x).greaterThan(0.5), across.y, across.x);
  const grid = varying(vec2(along, positionGeometry.y.add(0.5).mul(nsScale.y).div(layout.z)));
  const face = dot(normalGeometry.xz, vec2(7, 17)).add(floor(nsScale.x));
  const salt = dot(floor(nsOrigin.mul(4).add(0.5)), vec2(31, 11)).add(face);
  const design = varying(vec2(layout.w, mod(salt, 127)));
  const vSkylineCapMeters = varying(vec2(positionGeometry.x.mul(nsScale.x), positionGeometry.z.mul(nsScale.z)));
  const vSkylineFootprint = varying(vec2(nsScale.x, nsScale.z));
  const wallMaskV = varying(float(1.0).sub(smoothstep(0.35, 0.65, abs(normalGeometry.y))));
  const seedGrid = floor(nsOrigin.mul(0.73).add(vec2(nsScale.x, nsScale.z).mul(1.31)).add(0.25));
  const towerSeed = varying(arena
    ? dot(nsOrigin, vec2(0.004, 0.002)).add(0.18)
    : fract(sin(dot(seedGrid, vec2(127.1, 311.7))).mul(43758.5453)));
  const vSkylineRoofDist = varying(float(0.5).sub(positionGeometry.y).mul(nsScale.y).sub(arena ? 3.7 : 0));

  // Same staggered rolls, gutter and rain sheen as the WebGL roof caps.
  const edgeClear = vSkylineFootprint.mul(0.5).sub(abs(vSkylineCapMeters));
  const minClear = min(edgeClear.x, edgeClear.y);
  const rollSize = vec2(2.2, 7.6);
  const course = vSkylineCapMeters.div(rollSize);
  const roll = vec2(course.x, course.y.add(mod(floor(course.x), 2.0).mul(0.5)));
  const damp = nsHash21(floor(roll).add(floor(towerSeed.mul(31.0))));
  const well = smoothstep(0.9, 2.3, minClear);

  // Use the continuous grid for the filter footprint, independent of the chosen room.
  const cell = floor(grid);
  const style = floor(design.x.add(0.5));
  const seed = floor(design.y.add(0.5));
  const suite = nsHash21(vec2(floor(cell.x.div(3)).add(seed), cell.y));
  const room = nsHash21(cell.add(vec2(seed, 3)));
  const mech = float(1).sub(step(0.5, abs(mod(cell.y.add(style), 13).sub(7))));
  const row = select(vSkylineRoofDist.lessThan(1.7), float(7), mix(style, float(6), mech));
  const variant = fract(room.mul(5).add(suite.mul(2)));
  const tile = vec2(floor(variant.mul(8)), row);
  const footprint = fwidth(grid);
  const mip = clamp(log2(max(float(1), max(footprint.x, footprint.y).mul(48))), 0, 4);
  const bayUV = tile.add(0.125).add(fract(grid).mul(0.75)).div(8);
  const bay = texture(facadeMap, bayUV).level(mip);
  const roomMask = smoothstep(1.7, 2.05, vSkylineRoofDist).mul(float(1).sub(mech)).mul(wallMaskV);
  const glass = bay.g.mul(roomMask);

  mat.colorNode = Fn(() => {
    const wall = vec3(0.26, 0.275, 0.31).mul(bay.r).mul(suite.mul(0.13).add(0.92));
    const nsArchAlbedo = mix(wall, vec3(0.021, 0.042, 0.082), glass);
    const joint = abs(fract(roll.add(0.5)).sub(0.5)).mul(rollSize);
    const width = max(float(0.08), max(fwidth(vSkylineCapMeters.x), fwidth(vSkylineCapMeters.y)));
    const seam = float(1.0).sub(smoothstep(float(0.0), width, min(joint.x, joint.y))).mul(min(float(1.0), float(0.13).div(width)));
    const membrane = vec3(0.060, 0.084, 0.118).mul(float(0.82).add(damp.mul(0.35)).sub(seam.mul(0.4)))
      .mul(mix(float(0.36), float(1.0), well));
    const roofCapColor = mix(vec3(0.044, 0.061, 0.085), membrane, smoothstep(0.85, 1.15, minClear));

    return mix(roofCapColor, nsArchAlbedo.mul(wallTint), wallMaskV).mul(2.4);
  })();

  mat.roughnessNode = mix(float(0.72).sub(damp.mul(well).mul(0.32)), mix(float(0.86), float(0.15), glass), wallMaskV);

  mat.emissiveNode = Fn(() => {
    const occupied = nsHash21(vec2(cell.y.add(seed), 7.3));
    const lit = step(0.23, occupied).mul(max(step(0.58, suite), step(0.75, room)));
    const temp = nsHash21(cell.add(vec2(19, seed)));
    const bias = select(style.equal(0).or(style.equal(2)), float(0.2), select(style.equal(4), float(0), float(-0.22)));
    const warmth = temp.mul(0.44).add(suite.mul(0.56)).add(bias);
    const neutral = mix(vec3(1, 0.58, 0.25), vec3(0.95, 0.9, 0.8), smoothstep(0.36, 0.61, warmth));
    const lamp = mix(neutral, vec3(0.39, 0.76, 1), smoothstep(0.61, 0.85, warmth));
    const sheen = smoothstep(0.46, 0.98, sin(dot(grid, vec2(0.72, -0.32)).add(seed)));
    const sky = mix(vec3(0.012, 0.029, 0.072), vec3(0.068, 0.155, 0.23), sheen);
    const reflection = sky.mul(bay.a).mul(suite.mul(0.58).add(0.42));
    const interior = lamp.mul(uCoolTint).mul(bay.b).mul(room.mul(0.61).add(0.74));
    return mix(reflection, interior, lit).mul(roomMask).mul(uEmissiveGain);
  })();

  return mat;
}

/**
 * 6. Night Shift touring concert LED floor tiles (InstancedMesh with instanceColor).
 * @returns {any}
 */
export function createNightShiftStageLedTsl() {
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const vCol = instanceColor;
    const edge = min(vUv, vec2(1.0, 1.0).sub(vUv));
    const minEdge = min(edge.x, edge.y);
    const outerFrame = smoothstep(0.055, 0.095, minEdge);
    const innerGroove = smoothstep(0.032, 0.055, minEdge).mul(float(1.0).sub(outerFrame));

    const subUv = fract(vUv.mul(4.0));
    const subEdge = min(subUv, vec2(1.0, 1.0).sub(subUv));
    const cellMask = smoothstep(0.11, 0.19, min(subEdge.x, subEdge.y));
    const dCenter = length(subUv.sub(vec2(0.5, 0.5)));
    const cellGlow = float(1.0).sub(smoothstep(0.10, 0.44, dCenter));
    const diodeHotspot = float(1.0).sub(smoothstep(0.03, 0.16, dCenter));

    const microUv = fract(subUv.mul(2.0));
    const microEdge = min(microUv, vec2(1.0, 1.0).sub(microUv));
    const microMask = float(0.78).add(float(0.22).mul(smoothstep(0.06, 0.16, min(microEdge.x, microEdge.y))));

    const cornerPos = abs(vUv.sub(vec2(0.5, 0.5))).sub(vec2(0.455, 0.455));
    const fastener = float(1.0).sub(smoothstep(0.012, 0.024, length(cornerPos))).mul(float(1.0).sub(outerFrame));

    const bezel = vec3(0.018, 0.025, 0.042);
    const grooveCol = vec3(0.055, 0.072, 0.105);
    const led = vCol.mul(float(0.34).add(cellGlow.mul(0.56)).add(diodeHotspot.mul(0.38))).mul(microMask);
    const col = mix(bezel, led, outerFrame.mul(cellMask))
      .add(grooveCol.mul(innerGroove).mul(0.85))
      .add(vCol.mul(innerGroove).mul(0.28))
      .add(vec3(0.24, 0.30, 0.38).mul(fastener));
    // * NodeMaterial.setupDiffuseColor automatically multiplies colorNode by instanceColor;
    // * pre-divide by safe instanceColor so bezel/fasteners stay neutral and LEDs don't square it.
    const safeInst = max(vCol, vec3(1e-3, 1e-3, 1e-3));
    const alpha = mix(float(0.76), float(0.92), outerFrame.mul(cellMask));
    return vec4(col.div(safeInst), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return mat;
}

/**
 * 7. Night Shift slow-drifting colored club light-wash pools across the wet roof deck.
 * @returns {any}
 */
export function createNightShiftClubWashTsl() {
  const u = { uTime: uniform(0.0) };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });

  const goboPool = (/** @type {any} */ pUv, /** @type {any} */ center, /** @type {number} */ radius, /** @type {any} */ spin) => {
    const d = pUv.sub(center).div(radius);
    const r = length(d);
    const falloff = exp(r.mul(r).mul(-2.4));
    const angle = atan(d.y, d.x).add(spin);
    const gobo = float(0.72).add(float(0.28).mul(sin(angle.mul(4.0))).mul(smoothstep(0.15, 0.75, r)));
    return falloff.mul(gobo);
  };

  const outNode = Fn(() => {
    const vUv = uv();
    const westStage = vec2(float(0.24).add(sin(u.uTime.mul(0.36)).mul(0.04)), float(0.50).add(cos(u.uTime.mul(0.31)).mul(0.08)));
    const eastStage = vec2(float(0.76).add(cos(u.uTime.mul(0.34)).mul(0.04)), float(0.50).add(sin(u.uTime.mul(0.33)).mul(0.08)));
    const northLane = vec2(float(0.50).add(sin(u.uTime.mul(0.28).add(1.2)).mul(0.09)), float(0.28).add(cos(u.uTime.mul(0.41)).mul(0.04)));
    const southLane = vec2(float(0.50).add(cos(u.uTime.mul(0.31).add(2.4)).mul(0.09)), float(0.72).add(sin(u.uTime.mul(0.39)).mul(0.04)));

    const bWest = goboPool(vUv, westStage, 0.19, u.uTime.mul(0.25));
    const bEast = goboPool(vUv, eastStage, 0.19, u.uTime.mul(-0.22));
    const bNorth = goboPool(vUv, northLane, 0.15, u.uTime.mul(0.19));
    const bSouth = goboPool(vUv, southLane, 0.15, u.uTime.mul(-0.21));

    const edgeDist = min(vUv, vec2(1.0, 1.0).sub(vUv));
    const edgeMask = smoothstep(0.02, 0.10, min(edgeDist.x, edgeDist.y));

    const col = vec3(0.21, 0.85, 0.91).mul(bWest).mul(0.28)
      .add(vec3(0.64, 0.36, 1.0).mul(bEast).mul(0.28))
      .add(vec3(1.0, 0.25, 0.64).mul(bNorth).mul(0.20))
      .add(vec3(0.29, 0.66, 1.0).mul(bSouth).mul(0.20));

    const alpha = clamp(bWest.add(bEast).mul(0.24).add(bNorth.add(bSouth).mul(0.18)), 0.0, 0.32).mul(edgeMask);
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 8. Night Shift AC launcher rising updraft air-shimmer columns (InstancedMesh).
 * @returns {any}
 */
export function createNightShiftUpdraftTsl() {
  const u = { uTime: uniform(0.0) };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const vertical = smoothstep(0.0, 0.18, vUv.y).mul(float(1.0).sub(smoothstep(0.45, 1.0, vUv.y)));
    const angle = vUv.x.mul(6.2831853);
    const wispA = float(0.5).add(float(0.5).mul(sin(vUv.y.mul(14.0).sub(u.uTime.mul(5.2)).add(sin(angle.mul(3.0)).mul(1.4)))));
    const wispB = float(0.5).add(float(0.5).mul(sin(vUv.y.mul(23.0).sub(u.uTime.mul(7.8)).add(cos(angle.mul(5.0)).mul(1.1)))));
    const streak = pow(max(wispA.mul(0.65).add(wispB.mul(0.35)), float(1e-5)), float(1.7));
    const ndv = abs(dot(normalize(normalView), normalize(positionViewDirection)));
    const fresnel = pow(max(float(1.0).sub(ndv), float(1e-5)), float(1.35));
    const alpha = vertical.mul(float(0.14).add(streak.mul(0.28))).mul(float(0.45).add(fresnel.mul(0.55))).mul(0.36);
    // * NodeMaterial.setupDiffuseColor automatically multiplies colorNode by instanceColor (NS-01).
    const gain = float(0.72).add(streak.mul(0.45));
    return vec4(vec3(gain, gain, gain), clamp(alpha, 0.0, 1.0));
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 9. Night Shift distant street-level city sprawl disc.
 * @param {THREE.Color | number} abyssColor
 * @returns {any}
 */
export function createNightShiftCitySprawlTsl(abyssColor) {
  const u = {
    uAbyss: uniform(new THREE.Color(abyssColor)),
  };

  const mat = new MeshBasicNodeMaterial({
    fog: false,
    toneMapped: false,
  });

  const sprawlHash = (/** @type {any} */ p) => {
    const q = /** @type {any} */ (fract(p.mul(vec2(123.34, 456.21))));
    const d = dot(q, q.add(vec2(45.32, 45.32)));
    const r = vec2(q.x.add(d), q.y.add(d));
    return fract(r.x.mul(r.y));
  };
  const sprawlNoise = (/** @type {any} */ p) => {
    const i = floor(p);
    const f = fract(p);
    const w = f.mul(f).mul(vec2(3.0, 3.0).sub(f.mul(2.0)));
    return mix(
      mix(sprawlHash(i), sprawlHash(i.add(vec2(1.0, 0.0))), w.x),
      mix(sprawlHash(i.add(vec2(0.0, 1.0))), sprawlHash(i.add(vec2(1.0, 1.0))), w.x),
      w.y,
    );
  };

  mat.colorNode = Fn(() => {
    const xz = positionWorld.xz;
    const dist = length(xz);
    const ax = abs(xz);
    const outsideTower = smoothstep(37.0, 44.0, max(ax.x, ax.y));
    const artPhase = abs(fract(ax.sub(vec2(51.0, 51.0)).div(54.0).add(0.5)).sub(0.5)).mul(54.0);
    const roadDistX = min(select(ax.y.greaterThanEqual(46.0), ax.x, float(999.0)), select(ax.x.greaterThanEqual(38.0), artPhase.x, float(999.0)));
    const roadDistZ = min(select(ax.x.greaterThanEqual(46.0), ax.y, float(999.0)), select(ax.y.greaterThanEqual(38.0), artPhase.y, float(999.0)));

    const onRoadX = float(1.0).sub(smoothstep(4.6, 6.0, roadDistX));
    const onRoadZ = float(1.0).sub(smoothstep(4.6, 6.0, roadDistZ));
    const onRoad = max(onRoadX, onRoadZ).mul(outsideTower);
    const atIntersection = onRoadX.mul(onRoadZ).mul(outsideTower);
    const curbX = smoothstep(4.4, 5.2, roadDistX).mul(float(1.0).sub(smoothstep(5.8, 7.2, roadDistX)));
    const curbZ = smoothstep(4.4, 5.2, roadDistZ).mul(float(1.0).sub(smoothstep(5.8, 7.2, roadDistZ)));
    const curbBand = max(curbX, curbZ).mul(float(1.0).sub(onRoad.mul(0.85))).mul(outsideTower);

    const lampAlongX = float(1.0).sub(smoothstep(1.0, 5.4, abs(fract(xz.y.div(18.0).add(0.5)).sub(0.5)).mul(18.0)));
    const lampAlongZ = float(1.0).sub(smoothstep(1.0, 5.4, abs(fract(xz.x.div(18.0).add(0.5)).sub(0.5)).mul(18.0)));
    const lampPool = max(onRoadX.mul(lampAlongX), onRoadZ.mul(lampAlongZ)).mul(outsideTower);

    const laneX = float(1.0).sub(smoothstep(0.20, 0.58, roadDistX)).mul(step(0.45, fract(xz.y.div(9.0))));
    const laneZ = float(1.0).sub(smoothstep(0.20, 0.58, roadDistZ)).mul(step(0.45, fract(xz.x.div(9.0))));
    const laneGlow = max(laneX, laneZ).mul(outsideTower);

    const district = float(0.55).add(float(0.45).mul(sprawlNoise(xz.mul(0.0075).add(vec2(4.1, -2.7)))));
    const detailFade = float(1.0).sub(smoothstep(180.0, 450.0, dist));
    const abyssFade = smoothstep(190.0, 510.0, dist);

    const sodium = vec3(0.86, 0.54, 0.20);
    let col = mix(vec3(0.0005, 0.0009, 0.0022), vec3(0.0016, 0.0025, 0.0052), onRoad);
    col = col.add(vec3(0.0032, 0.0046, 0.0088).mul(curbBand).mul(detailFade));
    col = col.add(sodium.mul(lampPool).mul(float(0.095).add(district.mul(0.055))).mul(float(0.30).add(detailFade.mul(0.70))));
    col = col.add(sodium.mul(atIntersection).mul(0.11).mul(detailFade));
    col = col.add(vec3(0.58, 0.42, 0.22).mul(laneGlow).mul(0.085).mul(detailFade));
    return mix(col, u.uAbyss, abyssFade);
  })();

  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * 10. Night Shift distant rooftop searchlights (AdditiveBlending with FogExp2 transmittance).
 * @param {number} [fogDensity=0.00115]
 * @returns {any}
 */
export function createNightShiftSearchlightTsl(fogDensity = 0.00115) {
  const uFogDensity = uniform(fogDensity);

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const along = smoothstep(0.0, 0.08, vUv.y).mul(pow(max(float(1.0).sub(vUv.y), float(1e-5)), float(1.55)));
    const ndv = abs(dot(normalize(normalView), normalize(positionViewDirection)));
    const edge = pow(max(clamp(ndv, 0.0, 1.0), float(1e-5)), float(1.35));
    const alpha = along.mul(edge).mul(0.24);
    const fogDist = length(cameraPosition.sub(positionWorld));
    const fd = uFogDensity.mul(fogDist);
    const transmittance = exp(fd.mul(fd).negate());
    // * NodeMaterial.setupDiffuseColor automatically multiplies colorNode by instanceColor.
    return vec4(vec3(transmittance, transmittance, transmittance), clamp(alpha, 0.0, 1.0));
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return mat;
}

/**
 * 11. Night Shift nocturnal sky dome: moon, drifting moonlit clouds, urban glow, stars & distant skyline.
 * @param {{
 *   stars: THREE.Texture,
 *   district: THREE.Texture,
 *   moonMap: THREE.Texture,
 *   starGrid: THREE.Vector2,
 *   zenith: THREE.Color,
 *   horizon: THREE.Color,
 *   abyss: THREE.Color,
 *   cityGlow: THREE.Color,
 *   moonPosition: THREE.Vector3,
 *   moonRight: THREE.Vector3,
 *   moonUp: THREE.Vector3,
 *   moonTint: THREE.Color,
 *   moonRadius: number,
 * }} init
 * @returns {any}
 */
export function createNightShiftSkyTsl(init) {
  const u = {
    uStarGrid: uniform(init.starGrid.clone()),
    uZenith: uniform(init.zenith.clone()),
    uHorizon: uniform(init.horizon.clone()),
    uAbyss: uniform(init.abyss.clone()),
    uCityGlow: uniform(init.cityGlow.clone()),
    uMoonPosition: uniform(init.moonPosition.clone()),
    uMoonRight: uniform(init.moonRight.clone()),
    uMoonUp: uniform(init.moonUp.clone()),
    uMoonTint: uniform(init.moonTint.clone()),
    uMoonRadius: uniform(init.moonRadius),
    uStarThreshold: uniform(0.16),
    uTime: uniform(0.0),
    uCloudStrength: uniform(1.0),
  };

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  // * Pin unit sky sphere to the far plane independent of camera translation.
  const vSkyRay = varying(positionLocal);
  mat.vertexNode = Fn(() => {
    const camRay = mat3(cameraViewMatrix).mul(positionLocal);
    const clip = cameraProjectionMatrix.mul(vec4(camRay, float(1.0)));
    return vec4(clip.x, clip.y, clip.w.mul(0.99999), clip.w);
  })();

  const skyHash = (/** @type {any} */ p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123));
  const skyNoise = (/** @type {any} */ p) => {
    const i = floor(p);
    const f = fract(p);
    const w = f.mul(f).mul(vec2(3.0, 3.0).sub(f.mul(2.0)));
    return mix(
      mix(skyHash(i), skyHash(i.add(vec2(1.0, 0.0))), w.x),
      mix(skyHash(i.add(vec2(0.0, 1.0))), skyHash(i.add(vec2(1.0, 1.0))), w.x),
      w.y,
    );
  };
  const skyClouds = (/** @type {any} */ p0) => {
    const p1 = p0.mul(2.07).add(vec2(13.4, -7.8));
    const p2 = p1.mul(2.07).add(vec2(13.4, -7.8));
    return skyNoise(p0).mul(0.54).add(skyNoise(p1).mul(0.2592)).add(skyNoise(p2).mul(0.1244));
  };

  mat.colorNode = Fn(() => {
    const PI = float(3.141592653589793);
    const ray = normalize(vSkyRay);
    const col = mix(u.uHorizon, u.uZenith, smoothstep(0.02, 0.52, ray.y)).toVar();
    col.assign(mix(u.uAbyss, col, smoothstep(-0.08, 0.02, ray.y)));

    const azimuth = atan(ray.z, ray.x);
    const horizonBand = exp(max(float(0.0), ray.y).mul(-7.0)).mul(smoothstep(-0.04, 0.025, ray.y));
    const cityWave = float(0.72).add(float(0.28).mul(sin(azimuth.mul(2.0).add(0.9))).mul(cos(azimuth.mul(3.0).sub(0.5))));
    const neonHaze = mix(vec3(0.07, 0.20, 0.34), vec3(0.30, 0.10, 0.30), float(0.5).add(float(0.5).mul(sin(azimuth.mul(3.0).sub(0.8)))));
    col.addAssign(u.uCityGlow.rgb.add(neonHaze.mul(0.36)).mul(horizonBand).mul(cityWave));

    const smogArg = max(float(0.0), ray.y.sub(0.012)).mul(30.0);
    const smog = exp(smogArg.mul(smogArg).negate()).mul(smoothstep(-0.02, 0.012, ray.y));
    col.addAssign(vec3(0.20, 0.09, 0.07).mul(smog).mul(float(0.55).add(cityWave.mul(0.45))).mul(u.uCloudStrength));

    const toMoon = u.uMoonPosition;
    const moonDir = normalize(toMoon);
    const moonAlign = max(float(0.0), dot(ray, moonDir));

    const cloudMask = float(0.0).toVar();
    If(u.uCloudStrength.greaterThan(0.01).and(ray.y.greaterThan(0.025)), () => {
      const baseUV = ray.xz.div(ray.y.add(0.20));
      const cloudUV = vec2(baseUV.x.mul(0.72), baseUV.y.mul(1.38)).add(vec2(u.uTime.mul(0.007), u.uTime.mul(0.0025)));
      const rawCloud = skyClouds(cloudUV);
      const wisp = smoothstep(0.44, 0.76, rawCloud);
      const horizonFade = smoothstep(0.025, 0.22, ray.y).mul(float(1.0).sub(smoothstep(0.68, 0.95, ray.y)));
      cloudMask.assign(wisp.mul(horizonFade).mul(u.uCloudStrength));
      const cloudDark = u.uZenith.mul(0.45);
      const moonRim = pow(max(moonAlign, float(1e-5)), float(3.5));
      const cloudLit = mix(vec3(0.055, 0.095, 0.19), u.uMoonTint.mul(0.34), moonRim);
      const cloudColor = mix(cloudDark, cloudLit, smoothstep(0.44, 0.80, rawCloud).mul(float(0.22).add(moonRim.mul(0.78))));
      col.assign(mix(col, cloudColor, cloudMask.mul(0.72)));
    });

    const skyUv = vec2(azimuth.div(PI.mul(2.0)), asin(clamp(ray.y, -1.0, 1.0)).div(PI)).add(0.5);
    const grid = skyUv.mul(u.uStarGrid);
    const cellUV = floor(grid).add(0.5).div(u.uStarGrid);
    const star = texture(init.stars, vec2(fract(cellUV.x), cellUV.y));
    const starOffset = fract(grid).sub(star.rg).mul(vec2(max(float(0.15), length(ray.xz)), float(1.0)));
    const pixel = length(fwidth(ray)).mul(u.uStarGrid.y).div(PI);
    const starSize = mix(float(0.020), float(0.056), star.b);
    const starPoint = float(1.0).sub(smoothstep(starSize.mul(0.28), starSize.add(pixel.mul(0.42)), length(starOffset)));
    const visible = step(u.uStarThreshold, star.b).mul(smoothstep(0.045, 0.23, ray.y)).mul(float(1.0).sub(cloudMask.mul(0.78)));
    const starlight = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.82, 0.65), star.a);
    col.addAssign(starlight.mul(starPoint).mul(visible).mul(star.b).mul(1.08));

    const districtUv = vec2(skyUv.x, clamp(ray.y.add(0.036).div(0.19), 0.0, 1.0));
    const districtSample = texture(init.district, districtUv);

    const along = dot(toMoon, ray);
    const closest = ray.mul(along).sub(toMoon).div(u.uMoonRadius);
    const radial = length(closest);
    // * Sample moon texture unconditionally (WGSL uniform-control-flow safe).
    const discN = closest.sub(ray.mul(sqrt(max(float(0.0), float(1.0).sub(min(radial.mul(radial), float(1.0)))))));
    const moonFace = vec2(dot(discN, u.uMoonRight), dot(discN, u.uMoonUp)).mul(0.5).add(0.5);
    const moonSurface = texture(init.moonMap, clamp(moonFace, vec2(0.0, 0.0), vec2(1.0, 1.0))).r;

    If(along.greaterThan(0.0).and(radial.lessThan(3.4)), () => {
      const outerFade = float(1.0).sub(smoothstep(2.1, 3.4, radial));
      const wideGlow = exp(max(float(0.0), radial.sub(0.95)).mul(-1.55)).mul(outerFade).mul(0.038);
      const aureole = float(1.0).sub(smoothstep(0.96, 1.55, radial)).mul(0.058);
      col.addAssign(u.uMoonTint.mul(wideGlow.add(aureole)).mul(float(1.0).sub(cloudMask.mul(0.35))));
      If(radial.lessThan(1.008), () => {
        const key = max(float(0.0), dot(discN, normalize(vec3(-0.48, 0.58, 0.65))));
        const moon = u.uMoonTint.mul(float(0.20).add(key.mul(0.80))).mul(float(0.22).add(moonSurface.mul(0.78)));
        col.assign(mix(col, moon, float(1.0).sub(smoothstep(0.992, 1.008, radial))));
      });
    });

    col.assign(mix(col, districtSample.rgb, districtSample.a.mul(smoothstep(-0.036, 0.0, ray.y))));
    return col;
  })();

  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// Keep the WebGPU particle implementation out of the WebGL module graph.
export function createVentBatch() {
  return new WebGpuBatch();
}

// Same contact field as wetDeck in nightShiftEffects. Only evaluate the
// radial waves inside the active strip. Keep mirror samples unconditional.
function nightWake(puddles, pool, clarity) {
  const bounds = uniform(/** @type {THREE.Vector4} */ (puddles.bounds));
  const waves = /** @type {any} */ (uniformArray(puddles.waves, "vec4"));
  return Fn(() => {
    const deck = positionLocal.xy;
    const wake = float(0).toVar(), crest = float(0).toVar();
    const inside = deck.x.greaterThanEqual(bounds.x).and(deck.x.lessThanEqual(bounds.z))
      .and(deck.y.greaterThanEqual(bounds.y)).and(deck.y.lessThanEqual(bounds.w));
    If(inside.and(pool.greaterThan(0)), () => {
      Loop(puddles.waves.length, ({i}) => {
        const w = waves.element(i);
        const d = length(deck.sub(w.xy)).sub(w.z).mul(4.5);
        const ridge = max(0, d.mul(d).oneMinus()).mul(w.w);
        wake.addAssign(clamp(d, -1, 1).mul(ridge));
        crest.addAssign(ridge.mul(ridge));
      });
    });
    return vec2(clamp(wake, -1, 1).mul(.014), min(crest, 1)).mul(pool.mul(clarity.mul(.25).add(.75)));
  })();
}

export function createNightDeck(geometry, pass, roofMap, banks, puddles = null) {
  const reflection = reflector({resolutionScale:.5, bounces:false, samples:0});
  scaleMirror(reflection.reflector);
  const mat = new MeshBasicNodeMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, fog:false,
  });
  const surface = texture(roofMap, positionLocal.xy.div(72).add(.5));
  const pool = smoothstep(.01, .24, surface.r);
  const clarity = pool.mul(smoothstep(.56, .88, surface.g).oneMinus());
  const grain = surface.b;
  let mask = pool.mul(.56).add(clarity.mul(.38)).add(.21).mul(grain.mul(.32).add(.68));
  for (const bank of banks) {
    const rim = length(positionLocal.xy.sub(vec2(bank.x, bank.y))).sub(bank.z);
    mask = mask.mul(smoothstep(.03, 1.8, rim));
  }
  const wake = puddles ? nightWake(puddles, pool, clarity) : null;
  const coord = screenUV.flipX().add(vec2(0,grain.sub(.5).mul(mix(.024,.003,clarity)).sub(wake?.x ?? 0)));
  const offset = vec2(.0015,.008).mul(mix(1,.18,clarity));
  const sample = uvCoord => reflection.sample(uvCoord).rgb;
  const reflected = sample(coord).mul(.5).add(sample(coord.add(offset)).add(sample(coord.sub(offset))).mul(.25));
  const lit = wake ? reflected.add(vec3(.09,.24,.38).mul(wake.y)) : reflected;
  mat.colorNode = min(lit,vec3(1.6)).mul(vec3(.68,.78,.93)).mul(mask);
  const mesh = new THREE.Mesh(geometry,mat);
  mesh.rotation.x = -Math.PI/2;
  mesh.position.y = .014;
  mesh.renderOrder = 2;
  const node = reflection.reflector;
  const update = node.updateBefore.bind(node);
  node.updateBefore = frame => pass(frame.scene, () => update(frame));
  mesh.add(reflection.target);
  return Object.assign(mesh, {
    getRenderTarget(camera) { return node.getRenderTarget(node.getVirtualCamera(camera)); },
    dispose(){reflection.dispose(); mat.dispose();}
  });
}

export function createStoreDustBatch() {
  return new WebGpuBatch();
}

export function createStoreShaft(tint) {
  const mat = new MeshBasicNodeMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const view = normalize(cameraPosition.sub(positionWorld));
  const d = max(dot(normalWorld, view), 0);
  const h = uv().y;
  mat.colorNode = vec3(tint.r, tint.g, tint.b);
  mat.opacityNode = d.mul(d).mul(smoothstep(.02, .65, h)).mul(h.mul(.125).add(.039));
  return mat;
}

export function createStoreReflection(geometry, pass) {
  const reflection = reflector({ resolutionScale: .5, bounces: false, samples: 0 });
  scaleMirror(reflection.reflector);
  const mat = new MeshBasicNodeMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  // Spread the reflected panels vertically to match the waxed finish on WebGL.
  const coord = screenUV.flipX();
  let sum = vec3(0).add(vec3(0));
  for (let j = -3; j <= 3; j++) {
    for (let k = -1; k <= 1; k++) {
      sum = sum.add(reflection.sample(coord.add(vec2(k * .0025, j * .003))).rgb);
    }
  }
  mat.colorNode = min(sum.div(21), vec3(1.8)).mul(.38);
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .002;
  mesh.renderOrder = 3;
  mesh.add(reflection.target);
  const node = reflection.reflector;
  const update = node.updateBefore.bind(node);
  node.updateBefore = frame => pass(frame.scene, frame.camera, () => update(frame));
  return Object.assign(mesh, {
    getRenderTarget(camera) { return node.getRenderTarget(node.getVirtualCamera(camera)); },
    dispose(){ reflection.dispose(); mat.dispose(); }
  });
}
